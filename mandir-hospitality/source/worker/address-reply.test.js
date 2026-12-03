import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { env, exports } from "cloudflare:workers";
import { reset } from "cloudflare:test";
import { TABLES } from "../shared/workspace-engine.js";
import { signTwilioRequest } from "./twilio-webhook.js";
import { ADDRESS_FOLLOW_UP, ADDRESS_THANKS } from "./address-reply.js";

const chatwootUrl = "https://app.chatwoot.com/twilio/callback";
const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
const webhookUrl = "https://api.test/twilio/whatsapp";
let forwarded, sent, chatwootStatus;

beforeEach(async () => {
  await reset();
  forwarded = []; sent = []; chatwootStatus = 200;
  const sheet = Object.fromEntries(Object.entries(TABLES).map(([name, columns]) => [name, [columns]]));
  vi.stubGlobal("fetch", vi.fn(async (url, options = {}) => {
    if (String(url) === chatwootUrl) { forwarded.push(String(options.body)); return new Response("<Response/>", { status: chatwootStatus, headers: { "Content-Type": "text/xml" } }); }
    if (String(url) === twilioUrl) { sent.push(new URLSearchParams(String(options.body))); return Response.json({ sid: "SM" + "b".repeat(32), status: "queued" }, { status: 201 }); }
    if (String(url) === "https://sheet.test/exec") return Response.json({ ok: true, tables: structuredClone(sheet), ack: 0, adminDigest: "0".repeat(64) });
    throw Error(`Unexpected fetch: ${url}`);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const tap = async (payload, text) => {
  const form = new URLSearchParams({ MessageSid: "SM" + "a".repeat(32), AccountSid: env.TWILIO_ACCOUNT_SID, From: "whatsapp:+12025550101", To: env.TWILIO_WHATSAPP_FROM, ButtonPayload: payload, ButtonText: text, Body: text });
  return exports.default.fetch(new Request(webhookUrl, { method: "POST", body: form,
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": await signTwilioRequest(webhookUrl, form, env.TWILIO_AUTH_TOKEN) } }));
};

test("No on the address check forwards the tap and asks for the updated address", async () => {
  expect((await tap("address_no", "No")).status).toBe(200);
  expect(forwarded).toHaveLength(1);
  expect(sent).toHaveLength(1);
  expect(sent[0].get("To")).toBe("whatsapp:+12025550101");
  expect(sent[0].get("From")).toBe("whatsapp:+16105021100");
  expect(sent[0].get("Body")).toBe(ADDRESS_FOLLOW_UP);
  expect(sent[0].get("ContentSid")).toBeNull();
});

test("Yes on the address check gets a thank-you", async () => {
  expect((await tap("address_yes", "Yes")).status).toBe(200);
  expect(sent).toHaveLength(1);
  expect(sent[0].get("Body")).toBe(ADDRESS_THANKS);
});

test("Other buttons (seating, meals) do not send an address reply", async () => {
  expect((await tap("seat:x:y:no", "No")).status).toBe(200);
  expect(forwarded).toHaveLength(1);
  expect(sent).toHaveLength(0);
});

test("No follow-up when the inbox did not accept the tap (Twilio will retry)", async () => {
  chatwootStatus = 500;
  await tap("address_no", "No");
  expect(sent).toHaveLength(0);
});
