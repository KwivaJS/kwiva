// Hydrated instances — rows with an Eloquent-style API: `save/update/delete`,
// dirty checking (`isDirty/isClean/wasChanged/getOriginal`), `toJSON` with
// hidden/visible/appends, and relation handles (`post.author.load()`).
//
// Instances are plain objects (data as own props) with methods on this
// prototype and internals as non-enumerables.

import type { FieldsRecord, RelationBuilder } from "../fields";
import type { RelationNames, RowOf } from "../types";
import {
  computeDirty,
  computeOriginal,
  computeWasChanged,
  isTrashed,
} from "./dirty";
import {
  persistDelete,
  persistForceDelete,
  persistRestore,
  persistSave,
  persistUpdate,
} from "./persist";
import {
  associate,
  dissociate,
  loadMissing,
  refreshInstance,
  replicateInstance,
} from "./fluent";
import { serializeInstance } from "./serialize";

export interface InstanceApi {
  save(): Promise<this>;
  update(data: Record<string, unknown>): Promise<this>;
  refresh(): Promise<this>;
  replicate(except?: string[]): AnyInstance;
  loadMissing(relation: string): Promise<unknown>;
  associate(relation: string, id: string | null): this;
  dissociate(relation: string): this;
  delete(): Promise<boolean>;
  forceDelete(): Promise<boolean>;
  restore(): Promise<this>;
  readonly trashed: boolean;
  isDirty(field?: string | ((f: Record<string, string>) => string)): boolean;
  isClean(field?: string | ((f: Record<string, string>) => string)): boolean;
  wasChanged(field?: string | ((f: Record<string, string>) => string)): boolean;
  getOriginal(
    field?: string | ((f: Record<string, string>) => string)
  ): unknown;
  toJSON(): Record<string, unknown>;
}

/** Result of `sync()`: ids attached, detached, and pivot-updated. */
export interface PivotSyncResult {
  attached: string[];
  detached: string[];
  updated: string[];
}

/** Result of `toggle()`: ids attached and detached. */
export interface PivotToggleResult {
  attached: string[];
  detached: string[];
}

/**
 * manyToMany relation handle. `P` is the pivot's extra-column record declared
 * with `withPivot`; write payloads are typed against it.
 */
export interface ManyToManyHandle<
  P extends Record<string, unknown> = Record<string, unknown>,
> {
  load(): Promise<unknown>;
  attach(ids: string | string[], pivot?: Partial<P>): Promise<void>;
  detach(ids?: string | string[]): Promise<number>;
  sync(ids: string[], pivot?: Partial<P>): Promise<PivotSyncResult>;
  toggle(
    ids: string | string[],
    pivot?: Partial<P>
  ): Promise<PivotToggleResult>;
}

/** Handle type per relation kind: pivot writes only on manyToMany. */
type RelationHandle<B> =
  B extends RelationBuilder<"manyToMany", boolean, infer P>
    ? ManyToManyHandle<
        P extends Record<string, unknown> ? P : Record<string, unknown>
      >
    : { load(): Promise<unknown> };

/**
 * Typed hydrated instance: row fields plus the persistence API and
 * relation handles (`post.author.load()`, `post.tags.attach(id)`).
 */
export type InstanceRow<F extends FieldsRecord, R = RowOf<F>> = R & {
  /**
   * Pivot row attached to related rows loaded through manyToMany /
   * morphToMany. Optional: only pivot relation loads set it.
   */
  pivot?: Record<string, unknown>;
  save(): Promise<InstanceRow<F, R>>;
  update(data: Partial<R>): Promise<InstanceRow<F, R>>;
  refresh(): Promise<InstanceRow<F, R>>;
  replicate(except?: Array<keyof R>): InstanceRow<F, R>;
  loadMissing(relation: keyof RelationNames<F>): Promise<unknown>;
  associate(
    relation: keyof RelationNames<F>,
    id: string | null
  ): InstanceRow<F, R>;
  dissociate(relation: keyof RelationNames<F>): InstanceRow<F, R>;
  delete(): Promise<boolean>;
  forceDelete(): Promise<boolean>;
  restore(): Promise<InstanceRow<F, R>>;
  readonly trashed: boolean;
  isDirty(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  isClean(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  wasChanged(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): boolean;
  getOriginal(
    field?: keyof R | ((fields: Record<keyof R, keyof R>) => keyof R)
  ): unknown;
  toJSON(): Record<string, unknown>;
} & {
  [K in keyof RelationNames<F>]: RelationHandle<F[K]>;
};

/** Runtime `this` for instance methods: data index + API surface. */
export type AnyInstance = Record<string, unknown> & InstanceApi;

export class InstanceBase {
  save(this: AnyInstance): Promise<AnyInstance> {
    return persistSave(this);
  }

  update(
    this: AnyInstance,
    data: Record<string, unknown>
  ): Promise<AnyInstance> {
    return persistUpdate(this, data);
  }

  delete(this: AnyInstance): Promise<boolean> {
    return persistDelete(this);
  }

  forceDelete(this: AnyInstance): Promise<boolean> {
    return persistForceDelete(this);
  }

  restore(this: AnyInstance): Promise<AnyInstance> {
    return persistRestore(this);
  }

  async refresh(this: AnyInstance): Promise<AnyInstance> {
    await refreshInstance(this);
    return this;
  }

  replicate(this: AnyInstance, except: string[] = []): AnyInstance {
    return replicateInstance(this, except);
  }

  loadMissing(this: AnyInstance, relation: string): Promise<unknown> {
    return loadMissing(this, relation);
  }

  associate(
    this: AnyInstance,
    relation: string,
    id: string | null
  ): AnyInstance {
    associate(this, relation, id);
    return this;
  }

  dissociate(this: AnyInstance, relation: string): AnyInstance {
    dissociate(this, relation);
    return this;
  }

  get trashed(): boolean {
    return isTrashed(this as unknown as AnyInstance);
  }

  isDirty(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    return computeDirty(this, field);
  }

  isClean(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    return !computeDirty(this, field);
  }

  wasChanged(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): boolean {
    return computeWasChanged(this, field);
  }

  getOriginal(
    this: AnyInstance,
    field?: string | ((f: Record<string, string>) => string)
  ): unknown {
    return computeOriginal(this, field);
  }

  toJSON(this: AnyInstance): Record<string, unknown> {
    return serializeInstance(this);
  }
}
