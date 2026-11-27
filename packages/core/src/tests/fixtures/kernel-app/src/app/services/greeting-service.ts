import { defineService } from "@kwiva/core";

export const GreetingService = defineService(() => ({
  greet: (name: string) => `hello ${name}`,
}));
