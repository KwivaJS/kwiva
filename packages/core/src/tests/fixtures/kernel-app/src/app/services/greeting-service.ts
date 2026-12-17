import { defineService } from "@kwivajs/core";

export const GreetingService = defineService(() => ({
  greet: (name: string) => `hello ${name}`,
}));
