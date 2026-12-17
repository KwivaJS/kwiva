// Shared bench fixtures: the streamed video payload used by every target,
// mirroring SaltyAom/bun-http-framework-benchmark's `/video` requirement
// (Content-Type: video/mp4, Cache-Control: no-store, full transfer each time).
//
// This is an analysis artifact. It does not modify production source.

export const VIDEO = `${import.meta.dir}/public/benchmark.bin`;

/** Generate the 14 MB payload once when it is not checked in. */
export async function ensureVideo(): Promise<string> {
  if (!(await Bun.file(VIDEO).exists())) {
    const chunk = Buffer.alloc(1024 * 1024, 7);
    const parts: Buffer[] = [];
    for (let i = 0; i < 14; i++) parts.push(chunk);
    await Bun.write(VIDEO, Buffer.concat(parts));
  }
  return VIDEO;
}

export function videoResponse(): Response {
  return new Response(Bun.file(VIDEO).stream(), {
    headers: {
      "content-type": "video/mp4",
      "cache-control": "no-store",
    },
  });
}
