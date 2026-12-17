// Opt-in Resend transport for `@kwivajs/mail`.
//
// The hermetic default is the memory transport; this adapter is installed only
// when `RESEND_API_KEY` is present, so dev, CI and tests need no credentials.
// `src/config/mail.ts` names the transport and the env keys, never secrets.

import { installResendTransport } from "@kwivajs/mail-resend";

export function installMailTransport(): () => void {
  const apiKey = process.env["RESEND_API_KEY"];
  if (apiKey === undefined || apiKey === "") return () => undefined;
  const from = process.env["MAIL_FROM"];
  return installResendTransport({
    apiKey,
    ...(from === undefined ? {} : { from }),
  });
}
