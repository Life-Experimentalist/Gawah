# Trying Talk live on a phone without a tunnel

A browser only lets a page use the microphone on `https://` or on `localhost`. So the question is how to make the phone see Gawah as `localhost`, or to avoid the phone altogether.

None of these has been run by the author on a real phone yet. Treat the first run as the test.

## Which one first

1. **On the laptop, now.** It is the least to set up and has no outside link. Use this for the first test.
2. **Android phone over a USB cable (`adb reverse`)**, once the laptop run works. The phone then sees the laptop's Gawah as its own `localhost`, so its microphone and speaker are the real thing.
3. The rest are fallbacks.

An iPhone has no such cable route. For an iPhone use the laptop, or an https address.

## 1. On the laptop

Start Gawah with your keys (the keys file is read-only inside the container and never printed):

```bash
docker compose -f docker-compose.yml -f docker-compose.keys.yml up --build
```

- Person A: open <http://localhost:3000/app> in a normal window.
- Person B: open the same address in a **private window** (or a second browser profile). It is a separate identity, so you can scan A's code and approve as B on one screen. Use earphones, or the laptop's speaker will be heard as a person speaking.
- Press **Talk live** as A, speak, answer the read-back, and approve as B.

## 2. Android phone over USB (`adb reverse`)

You need Android platform-tools on the laptop, USB debugging on in the phone (Settings, Developer options), and the phone connected by cable.

```bash
adb devices                      # the phone should be listed
adb reverse tcp:3000 tcp:3000    # the phone's localhost:3000 now goes to the laptop's port 3000
```

On the phone, open Chrome and go to <http://localhost:3000/app>. Chrome treats `localhost` as a secure page, so the microphone prompt appears. Close the tab or run `adb reverse --remove tcp:3000` when done.

Nothing goes through an outside server except the model calls the app makes with your keys.

## 3. Same Wi-Fi, no cable (Android Chrome only, testing only)

On the phone, open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://<laptop-ip>:3000`, turn it on and relaunch Chrome. Then open that address. This switches off a safety check for that address, so turn it off again afterwards. Not tried.

## 4. Same Wi-Fi with a local https address

`docker compose ... -f docker-compose.https.yml --profile lan up` serves `https://<laptop-ip>:3443` with a certificate the phone does not trust, so the phone will warn and the microphone may stay blocked. Not tried.

## 5. A web address (the Cloudflare quick tunnel)

Works from anywhere but is an outside link that anyone who has it can use to spend your keys. It is in `docker-compose.https.yml`. Prefer the options above for your own testing.

## What to look at in the first run

- Does the browser ask for the microphone, and does the speech turn into words in the language you spoke?
- Does Gawah read the amount back, and does a plain "yes" save it?
- Does the other person see who gave the money, who pays it back, and the real date for words like "tomorrow"?
- Is the delay between your last word and the first sound back tolerable? The page shows it in milliseconds.
