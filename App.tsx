import React, {useEffect, useRef, useState} from 'react';
import {Image, Linking, Platform, ScrollView, Text} from 'react-native';
import config from './probe.config.json';

// A is the probe server (server.mjs). B is a host that does not exist.
// For every link we record the host that `new URL(link)` reports, then use
// the link. Whatever reaches the server is the host the platform really used.
const A: string = config.server;
const B = 'nonexistent.invalid';
const SHAPES: Array<[string, (scheme: string, tag: string) => string]> = [
  ['control', (s, t) => `${s}://${A}/x@${B}/${t}-control`],
  ['A\\@B', (s, t) => `${s}://${A}\\@${B}/${t}-via-A`],
  ['B\\@A', (s, t) => `${s}://${B}\\@${A}/${t}-via-B`],
];
const TIMEOUT_MS = 8000;
const SKIP: Array<string> = config.skip ?? [];

function jsHost(link: string): string {
  try {
    // URL only reports a host for http(s), so ask about the http form.
    return new URL(link.replace(/^ws/, 'http')).hostname;
  } catch (e) {
    return 'throw';
  }
}

function withTimeout(work: Promise<string>): Promise<string> {
  return Promise.race([
    work,
    new Promise<string>(resolve =>
      setTimeout(() => resolve('no answer (timeout)'), TIMEOUT_MS),
    ),
  ]);
}

const KINDS: {[kind: string]: (link: string) => Promise<string>} = {
  fetch: link =>
    fetch(link).then(
      () => 'REACHED SERVER',
      () => 'not reached',
    ),
  websocket: link =>
    new Promise(resolve => {
      const socket = new WebSocket(link);
      socket.onopen = () => {
        resolve('REACHED SERVER');
        socket.close();
      };
      socket.onerror = () => resolve('not reached');
    }),
  'image-prefetch': link =>
    Image.prefetch(link).then(
      ok => (ok ? 'REACHED SERVER' : 'not reached'),
      () => 'not reached',
    ),
};

type ImageProbe = {shape: string; link: string};
const IMAGE_PROBES: Array<ImageProbe> = SHAPES.map(([shape, make]) => ({
  shape,
  link: make('http', 'img-component'),
}));
const LINKING = SHAPES.map(([shape, make]) => ({
  shape,
  link: make('http', 'linking'),
}));

export default function App() {
  const [lines, setLines] = useState<string[]>([`Platform: ${Platform.OS}`]);
  const [showImages, setShowImages] = useState(false);
  const imageDone = useRef<{[link: string]: (result: string) => void}>({});

  useEffect(() => {
    (async () => {
      const report: string[] = [`Platform: ${Platform.OS}`];
      const add = (kind: string, shape: string, link: string, result: string) => {
        const line = `${kind} | ${shape} | URL says ${jsHost(link)} | ${result}`;
        report.push(line);
        setLines(l => [...l, line]);
      };
      for (const kind of Object.keys(KINDS)) {
        for (const [shape, make] of SHAPES) {
          const scheme = kind === 'websocket' ? 'ws' : 'http';
          const link = make(scheme, kind === 'image-prefetch' ? 'img-prefetch' : kind);
          // Stock Android throws in WebSocketModule.connect for a backslash
          // link and the whole app closes, so that case is run on its own.
          if (SKIP.includes(`${Platform.OS}|${kind}|${shape}`)) {
            add(kind, shape, link, 'SKIPPED (crashes the app)');
            continue;
          }
          add(kind, shape, link, await withTimeout(KINDS[kind](link)));
        }
      }
      const images = IMAGE_PROBES.map(probe =>
        withTimeout(
          new Promise<string>(resolve => {
            imageDone.current[probe.link] = resolve;
          }),
        ).then(result => add('image-component', probe.shape, probe.link, result)),
      );
      setShowImages(true);
      await Promise.all(images);
      await fetch(`http://${A}/__report`, {method: 'POST', body: report.join('\n')});
      // The runner picks one Linking case per launch, since it leaves the app.
      const which = await (await fetch(`http://${A}/__linking`)).text();
      const chosen = LINKING[Number(which)];
      if (chosen != null) {
        const line = `linking | ${chosen.shape} | URL says ${jsHost(chosen.link)} | opening`;
        setLines(l => [...l, line]);
        await fetch(`http://${A}/__report`, {method: 'POST', body: line});
        await Linking.openURL(chosen.link);
      }
    })();
  }, []);

  return (
    <ScrollView
      style={{backgroundColor: 'white'}}
      contentContainerStyle={{padding: 16, paddingTop: 70}}>
      {lines.map((line, i) => (
        <Text key={i} style={{fontSize: 12, marginBottom: 8, color: 'black'}}>
          {line}
        </Text>
      ))}
      {showImages &&
        IMAGE_PROBES.map(probe => (
          <Image
            key={probe.link}
            source={{uri: probe.link}}
            style={{width: 4, height: 4}}
            onLoad={() => imageDone.current[probe.link]?.('REACHED SERVER')}
            onError={() => imageDone.current[probe.link]?.('not reached')}
          />
        ))}
    </ScrollView>
  );
}
