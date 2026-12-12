import type { SendOtp } from "./types";
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS } from "./constants";

const OTP_TTL_MINUTES = Math.round(OTP_TTL_SECONDS / 60);

/** Development logs show enough to identify the account, never the full address. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, 1)}***@${email.slice(at + 1)}`;
}

type BrevoConfig = {
  apiKey: string;
  senderEmail: string;
  senderName: string;
};

function brevoConfig(env: NodeJS.ProcessEnv): BrevoConfig | null {
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) return null;

  const senderEmail = env.BREVO_SENDER_EMAIL?.trim();
  if (!senderEmail) {
    throw new Error("BREVO_SENDER_EMAIL is required when BREVO_API_KEY is set.");
  }

  return {
    apiKey,
    senderEmail,
    senderName: env.BREVO_SENDER_NAME?.trim() || "APEX GRID",
  };
}

function buildHtml(code: string): string {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#0B0D12;color:#F4F6FA;font-family:Inter,Arial,sans-serif">
    <div style="max-width:480px;margin:0 auto;padding:32px 24px">
      <p style="margin:0 0 24px;font-size:13px;letter-spacing:2px;color:#00D2BE;font-weight:700">APEX GRID</p>
      <h1 style="margin:0 0 8px;font-size:22px;color:#F4F6FA">Ton code de connexion</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94A3B8">
        Saisis ce code à 6 chiffres dans l'application. Il est valable ${OTP_TTL_MINUTES} minutes et utilisable une seule fois.
      </p>
      <p style="margin:0 0 24px;padding:18px 12px;background:#141821;border:1px solid #232A3B;border-radius:16px;text-align:center;font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#F4F6FA">
        ${code}
      </p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#94A3B8">
        ${OTP_MAX_ATTEMPTS} tentatives maximum. Si tu n'es pas à l'origine de cette demande, ignore simplement cet e-mail.
      </p>
    </div>
  </body>
</html>`;
}

async function sendBrevoOtp(
  config: BrevoConfig,
  input: { email: string; code: string },
): Promise<void> {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": config.apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: config.senderEmail, name: config.senderName },
      to: [{ email: input.email }],
      subject: "APEX GRID — ton code de connexion",
      textContent: `APEX GRID\n\nTon code de connexion : ${input.code}\n\nValable ${OTP_TTL_MINUTES} minutes, ${OTP_MAX_ATTEMPTS} tentatives maximum. Si tu n'es pas à l'origine de cette demande, ignore cet e-mail.`,
      htmlContent: buildHtml(input.code),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Brevo responded with HTTP ${response.status}.`);
  }
}

/**
 * Builds the e-mail sender. In development without Brevo credentials, the
 * code is printed to the server log instead of being sent — it is never
 * returned to the browser. In production, a missing key makes the send fail.
 */
export function createSendOtp(env: NodeJS.ProcessEnv = process.env): SendOtp {
  const config = brevoConfig(env);

  if (!config) {
    if (env.NODE_ENV === "production") {
      return async () => {
        throw new Error("BREVO_API_KEY is not configured.");
      };
    }
    return async ({ email, code }) => {
      // Dev-only: allows local testing without an e-mail provider.
      console.info(`[auth][dev] OTP for ${maskEmail(email)}: ${code}`);
    };
  }

  return async (input) => sendBrevoOtp(config, input);
}
