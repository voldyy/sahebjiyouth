// Mailing-address check (Twilio template mailing_address_verify_v1, quick replies "Yes" = address_yes, "No" = address_no).
// A "Yes" tap gets a short thank-you; a "No" tap gets one free-form follow-up asking for the updated address. The person's typed answer
// then reaches the Chatwoot inbox like any other reply. The tap itself opens WhatsApp's 24-hour window,
// so no template is needed for the follow-up.
const SENDER = "whatsapp:+16105021100";
const MESSAGING_SERVICE_SID = "MG88f1fc4ecdb340549c259343d48d7f54";
export const ADDRESS_FOLLOW_UP = "Thank you for letting us know. Please reply with your updated mailing address (street, apartment or unit if any, city, state and ZIP code) so we can update our records.";

export const ADDRESS_THANKS = "Thank you for confirming your address. Jai Shri Swaminarayan!";
const REPLIES = { address_no: ADDRESS_FOLLOW_UP, address_yes: ADDRESS_THANKS };

export function addressFollowUpNeeded(params) {
  return Object.hasOwn(REPLIES, params.get("ButtonPayload") || "") && /^whatsapp:\+\d{8,15}$/.test(params.get("From") || "");
}

export async function sendAddressFollowUp(env, params, fetchImpl = fetch) {
  if (!/^AC[0-9a-f]{32}$/i.test(env.TWILIO_ACCOUNT_SID || "") || !/^SK[0-9a-f]{32}$/i.test(env.TWILIO_API_KEY || "") || !env.TWILIO_API_SECRET) {
    throw new Error("Twilio configuration is invalid.");
  }
  const response = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${env.TWILIO_API_KEY}:${env.TWILIO_API_SECRET}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ From: SENDER, To: params.get("From"), MessagingServiceSid: MESSAGING_SERVICE_SID, Body: REPLIES[params.get("ButtonPayload")] }),
    signal: AbortSignal.timeout(10000),
    redirect: "manual",
  });
  let result = null;
  try { result = await response.json(); } catch (_) { /* reported below */ }
  if (!response.ok || !/^(SM|MM)[0-9a-f]{32}$/i.test(result?.sid || "")) throw new Error(`Twilio did not accept the address follow-up (HTTP ${response.status}).`);
  return result.sid;
}
