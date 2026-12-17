// @kwivajs/cli — terminal I/O domain (ADR-0134).
export { renderBanner, type BannerOptions } from "./banner";
export { createOutput, type Output, type OutputOptions } from "./output";
export { createInput, createSpinner, type InputOptions } from "./input";
export { renderError, suggest, type ErrorFrameOptions } from "./error";
export { createStyle, useColor, type Style } from "./style";
