import { afterEach, describe, expect, it, vi } from "vitest";

import { createSendOtp, maskEmail } from "@/lib/auth/brevo";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createSendOtp — Brevo (§5)", () => {
  it("posts the code to Brevo with the API key", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const send = createSendOtp({
      NODE_ENV: "production",
      BREVO_API_KEY: "brevo-key",
      BREVO_SENDER_EMAIL: "no-reply@example.com",
      BREVO_SENDER_NAME: "APEX GRID",
    });

    await send({ email: "florian@example.com", code: "123456" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init.headers as Record<string, string>)["api-key"]).toBe(
      "brevo-key",
    );

    const body = JSON.parse(String(init.body)) as {
      to: { email: string }[];
      subject: string;
      htmlContent: string;
      textContent: string;
    };
    expect(body.to).toEqual([{ email: "florian@example.com" }]);
    expect(body.htmlContent).toContain("123456");
    expect(body.textContent).toContain("123456");
    expect(body.subject).not.toContain("123456");
  });

  it("fails when Brevo returns an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    const send = createSendOtp({
      NODE_ENV: "production",
      BREVO_API_KEY: "brevo-key",
      BREVO_SENDER_EMAIL: "no-reply@example.com",
    });

    await expect(
      send({ email: "florian@example.com", code: "123456" }),
    ).rejects.toThrow(/HTTP 500/);
  });

  it("refuses to send in production without a key", async () => {
    const send = createSendOtp({ NODE_ENV: "production" });
    await expect(
      send({ email: "florian@example.com", code: "123456" }),
    ).rejects.toThrow(/BREVO_API_KEY/);
  });

  it("logs the code only in development without a key", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const send = createSendOtp({ NODE_ENV: "development" });

    await send({ email: "florian@example.com", code: "123456" });

    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0]?.[0]).toContain("123456");
    expect(info.mock.calls[0]?.[0]).not.toContain("florian@example.com");
    expect(maskEmail("florian@example.com")).toBe("f***@example.com");
  });

  it("rejects a missing sender email when a key is configured", () => {
    expect(() =>
      createSendOtp({
        NODE_ENV: "production",
        BREVO_API_KEY: "brevo-key",
      }),
    ).toThrow(/BREVO_SENDER_EMAIL/);
  });
});
