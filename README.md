# VAgent

VAgent is a small Android assistant app: you type or speak a task in Hinglish and the app carries it out with the right app on your phone.

Made by Vishal.

## What it does (v1.0)

| Task | How it works |
| --- | --- |
| WhatsApp message | Opens WhatsApp with the message already typed to the contact you named. You tap Send. |
| Email | Opens your mail app's compose screen with recipient, subject and body filled. You tap Send. |
| Maps navigation | Opens Google Maps with turn-by-turn navigation started to the place you named. |
| Shopping search | Opens Amazon / Flipkart / Meesho with your search. No checkout, ever. |
| Call | Opens the dialer with the number filled. |
| SMS | Opens Messages with the text filled. |
| Reminder | Opens the calendar event editor with title and time filled. |

Every action is a standard Android intent. Nothing reads other apps' screens, nothing auto-replies, nothing pays.

## AI brain (optional)

Settings → AI brain → paste a Google Gemini API key from https://aistudio.google.com/apikey (free tier, no card). With a key the app understands free-form sentences. Without a key the built-in fixed-command parser still handles the patterns shown on the home screen.

The key is stored on the device only (SharedPreferences) and is sent only to Google's Gemini endpoint.

## Build

The APK is built without Gradle: `aapt2` + `ecj` + `d8` + `zipalign` + `apksigner`, WebView UI in `assets/www`.

- package `com.vishal.vagent`
- minSdk 24, targetSdk 34
- signed with the VAgent release keystore

## Limits, stated plainly

- WhatsApp does not allow third-party apps to send messages or auto-reply. VAgent prepares the message; you send it.
- No background automation: the app acts only when you ask it to.
- No payments.
