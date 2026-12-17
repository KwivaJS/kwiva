import { defineApp } from "@kwivajs/core";

// The shared boot seam discovers the rest from the default folders:
// models, Panel descriptors, pages and layouts.
export const app = defineApp({ name: "panel-app" });
