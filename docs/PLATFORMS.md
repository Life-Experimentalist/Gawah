# Platforms: web, phone apps and basic phones

One server, one API, many ways in. Nothing below is built except the first row. Costs and store rules were not checked for this note; confirm them before planning.

## The rule that keeps this interoperable

Every client does the same four things, and none of them decides anything:

1. Sends what was said (text, and the audio if recorded) and what each person chose.
2. Shows what the server returns, including the labels that say a model wrote something.
3. Holds its own secret key (`Authorization: Bearer <id>.<key>`).
4. Can fetch the evidence pack as JSON (`docs/interop/evidence.schema.json`) and the recordings by hash.

The contract is `docs/interop/openapi.yaml`. A test keeps it from drifting from `src/app.js`. Rules (numbers, questions, lawyer flags, approvals, the seal) stay on the server, so an Android app, a web page and a phone-call gateway cannot disagree about a deal.

## Where each one stands

| Client | State | What it would take | Honest caveats |
|---|---|---|---|
| Web page | Built | Nothing | Needs a modern browser. Microphone needs https or localhost. |
| Installable web app (PWA) | Built: manifest, icons, service worker | Test on real Android and iPhone | The app opens offline; a deal still needs the network. iPhone support for the microphone in an installed web app has to be tried on a device. |
| Android app | Not built | Wrap the web app: a Trusted Web Activity (small, uses Chrome) or Capacitor (a WebView with native plugins) | A Google Play developer account has a one-time fee. Play review wants a privacy policy, and recording audio needs a clear in-app consent screen. |
| iPhone app | Not built | Capacitor wrapper | An Apple developer account has a yearly fee. App review is stricter about web wrappers; a PWA has no review. Needs a Mac to build. |
| Basic phone, by voice call | Not built | A phone number that answers with a voice menu (IVR), connected to the same API | Needs a telephony provider and a number. That is a running cost, which cuts against "no ongoing costs". |
| Basic phone, by SMS or USSD | Not built | An SMS or USSD gateway | In India an SMS sender must be registered (DLT), and USSD needs an agreement with an operator. Slow to get and not free. SMS cannot carry audio. |
| Other assistants (OpenAI, etc.) | Not built | A client that speaks the OpenAPI contract | Two people on different assistants only work if both sides use the same record format. That format exists; a second client does not. |

## How a basic phone would fit

A basic phone cannot scan a QR code or show a screen. The design that fits the rest of Gawah:

- The person with the basic phone calls a number. The call is the "phone": the server holds the key.
- They are connected to the other person by a short code the other person reads out, in place of the QR scan.
- The explanation is read aloud in their language and they approve with a keypress or by saying yes. The call recording is the audio, hashed like any other.

What this does not solve: proof of who is on the line, and the cost of the number and the calls. Do not promise it until a provider has been priced.

## Order we would do it in

1. Try the PWA on two real phones and fix what breaks.
2. Wrap it for Android (Trusted Web Activity) and test with real users, free of any store, as a downloaded APK first.
3. Decide, with a lawyer's input on recording consent and data, whether anyone outside a private room should use it.
4. Only then price a call gateway.
