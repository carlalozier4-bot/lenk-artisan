import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, askClaude, imageFromDataUrl, transcribeFrench } from "@/lib/ai.server";

function fakeSupabase(count: number, monthly = { used: 0, quota: 100 }) {
  const inserts: unknown[] = [];
  const query: Record<string, unknown> = {};
  query["select"] = () => query;
  query["eq"] = () => query;
  query["gte"] = () => Promise.resolve({ count, error: null });
  return {
    inserts,
    client: {
      rpc: (name: string) => Promise.resolve({ data: name === "ai_authorize" ? { ...monthly, allowed: monthly.used < monthly.quota, consumed_credit: false } : monthly, error: null }),
      from: () => ({
        select: query["select"],
        insert: (row: unknown) => {
          inserts.push(row);
          return Promise.resolve({ error: null });
        },
      }),
    } as never,
  };
}

describe("ai.server", () => {
  const original = { ...process.env };
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    process.env = { ...original };
  });

  it("refuse proprement sans clé", async () => {
    delete process.env["ANTHROPIC_API_KEY"];
    const { client } = fakeSupabase(0);
    await expect(
      askClaude({ supabase: client, companyId: "c", kind: "t", system: "s", content: "x" }),
    ).rejects.toThrow(AiError);
    delete process.env["OPENAI_API_KEY"];
    await expect(transcribeFrench(client, "c", new Blob(["a"]))).rejects.toThrow(/dictée vocale/);
  });

  it("bloque au-delà du plafond quotidien, sans appeler l'API", async () => {
    process.env["ANTHROPIC_API_KEY"] = "test";
    process.env["AI_DAILY_CALLS_PER_COMPANY"] = "3";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { client } = fakeSupabase(3);
    await expect(
      askClaude({ supabase: client, companyId: "c", kind: "t", system: "s", content: "x" }),
    ).rejects.toThrow(/Limite quotidienne/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renvoie l'objet structuré et enregistre la consommation", async () => {
    process.env["ANTHROPIC_API_KEY"] = "test";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          stop_reason: "tool_use",
          content: [{ type: "tool_use", input: { ok: true } }],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200 },
      ),
    );
    const { client, inserts } = fakeSupabase(0);
    const result = await askClaude({
      supabase: client,
      companyId: "c",
      kind: "t",
      system: "s",
      content: "x",
      schema: { type: "object" },
    });
    expect(result).toEqual({ ok: true });
    expect(inserts).toEqual([{ company_id: "c", kind: "t", input_tokens: 10, output_tokens: 5 }]);
  });

  it("n'expose pas le détail d'une erreur de l'API", async () => {
    process.env["ANTHROPIC_API_KEY"] = "test";
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("secret interne", { status: 500 }),
    );
    const { client } = fakeSupabase(0);
    await expect(
      askClaude({ supabase: client, companyId: "c", kind: "t", system: "s", content: "x" }),
    ).rejects.toThrow(/indisponible/);
  });

  it("décode une image en data URL", () => {
    expect(imageFromDataUrl("data:image/png;base64,AAAA")).toEqual({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: "AAAA" },
    });
    expect(() => imageFromDataUrl("data:text/html;base64,AAAA")).toThrow(AiError);
  });
});

import { anthropicCause } from "@/lib/ai.server";
describe("anthropicCause", () => {
  it("explique les refus courants", () => {
    expect(anthropicCause(401, "")).toMatch(/ANTHROPIC_API_KEY/);
    expect(anthropicCause(400, "Your credit balance is too low")).toMatch(/crédit/);
    expect(anthropicCause(404, "")).toMatch(/ANTHROPIC_MODEL/);
    expect(anthropicCause(429, "")).toMatch(/trop de demandes/);
    expect(anthropicCause(529, "")).toMatch(/surchargé/);
  });
});

describe("quota mensuel", () => {
  it("bloque quand le quota du mois est atteint, sans appeler l'API", async () => {
    process.env["ANTHROPIC_API_KEY"] = "test";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { client } = fakeSupabase(0, { used: 30, quota: 30 });
    await expect(askClaude({ supabase: client, companyId: "c", kind: "t", system: "s", content: "x" })).rejects.toThrow(/30 sur 30/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

import { transcriptionError } from "@/lib/ai.server";
describe("messages de transcription", () => {
  it("distingue clé refusée, saturation, format", () => {
    expect(transcriptionError(401)).toMatch(/mal configuré/);
    expect(transcriptionError(429)).toMatch(/saturé|épuisés/);
    expect(transcriptionError(400)).toMatch(/Format/);
    expect(transcriptionError(500)).toMatch(/indisponible/);
  });
});
