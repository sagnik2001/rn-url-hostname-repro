# React Native `URL.hostname` reproducer

`new URL(link).hostname` can name a different host than the one React Native connects to, and iOS and Android connect to different hosts for a URL with a backslash.

The app builds three links for each API. `A` is the probe server in this repo, `B` is `nonexistent.invalid`:

| Name | Link |
|---|---|
| control | `http://A/x@B/…` |
| `A\@B` | `http://A\@B/…` |
| `B\@A` | `http://B\@A/…` |

For each link it shows `new URL(link).hostname`, then uses the link with `fetch`, `WebSocket`, `Image.prefetch`, `<Image>` and `Linking.openURL`. Anything that shows up in the server output went to `A`.

## Run

```sh
npm install
node server.mjs          # leave running; prints every request it gets
```

iOS simulator:

```sh
cd ios && bundle install && bundle exec pod install && cd ..
npm run ios
```

Android device or emulator:

```sh
adb reverse tcp:8099 tcp:8099
npm run android -- --mode release
```

`Linking.openURL` leaves the app, so it runs one link per launch. Pick it before launching: `curl localhost:8099/__set-linking/1` (0 = control, 1 = `A\@B`, 2 = `B\@A`).

To use a phone that reaches the server over Wi-Fi, start the server with `HOST=0.0.0.0` and put the computer's address in `probe.config.json`.

## Result on React Native 0.89.1

| Link | `URL.hostname` | iOS connects to | Android connects to |
|---|---|---|---|
| `http://A/x@B/…` | `B` | `A` | `A` |
| `http://A\@B/…` | `B` | `B` | `A` |
| `http://B\@A/…` | `A` | `A` | `B` |

The result is the same for every API above, with one exception: on Android a `WebSocket` with a backslash link throws in `WebSocketModule.connect` and closes the app, so `probe.config.json` skips those two cases there.

## What is changed from the template

`App.tsx`, `server.mjs`, `probe.config.json`, this README, and `android:usesCleartextTraffic="true"` so a release build can use plain HTTP to localhost.

## Screenshots

`screenshots/ios-before.png` and `screenshots/android-before.png` are from stock 0.89.1. The `-after` ones are the same app with the proposed fix applied to React Native.
