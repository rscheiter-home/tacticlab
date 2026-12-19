import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type RefAttributes,
} from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import type { EngineTransport } from '../../engine/EngineService';

/**
 * Runs the bundled Stockfish page in a hidden WebView. The engine itself runs
 * in a Web Worker in the WebView's own process, so neither the React Native
 * JS thread nor the UI thread does any searching. The page's content security
 * policy blocks all network access.
 */

// A fixed secure-looking origin, so that blob workers are allowed. Nothing is ever loaded from it.
const BASE_URL = 'https://engine.tacticlab.invalid/';

let htmlCache: Promise<string> | null = null;
function loadHtml(): Promise<string> {
  htmlCache ??= (async () => {
    const asset = Asset.fromModule(require('../../../assets/engine/engine.html'));
    await asset.downloadAsync();
    if (!asset.localUri) throw new Error('The analysis engine is missing from the app.');
    return new File(asset.localUri).text();
  })().catch((e) => {
    htmlCache = null;
    throw e;
  });
  return htmlCache;
}

// The library types its props as "& undefined" by default, which collapses to never.
const EngineWebView = WebView as unknown as ComponentType<WebViewProps & RefAttributes<WebView>>;

type Handlers = Parameters<EngineTransport['start']>[0];

export const EngineHost = forwardRef<EngineTransport>(function EngineHost(_props, ref) {
  const web = useRef<WebView>(null);
  const handlers = useRef<Handlers | null>(null);
  const ready = useRef<{ resolve: () => void; reject: (e: Error) => void } | null>(null);
  const pageCount = useRef(0);
  const [page, setPage] = useState<{ key: number; html: string } | null>(null);

  const transport = useMemo<EngineTransport>(
    () => ({
      async start(h) {
        ready.current?.reject(new Error('The engine was restarted.'));
        handlers.current = h;
        const html = await loadHtml();
        return new Promise<void>((resolve, reject) => {
          ready.current = { resolve, reject };
          // A key that was never used before replaces the WebView, which ends the old engine process.
          const key = ++pageCount.current;
          setPage({ key, html });
        });
      },
      send(commands) {
        web.current?.injectJavaScript(`window.__uci(${JSON.stringify(commands)});true;`);
      },
      dispose() {
        handlers.current = null;
        ready.current = null;
        setPage(null);
      },
    }),
    [],
  );
  useImperativeHandle(ref, () => transport, [transport]);
  useEffect(
    () => () => {
      handlers.current = null;
    },
    [],
  );

  const fail = (message: string) => {
    ready.current?.reject(new Error(message));
    ready.current = null;
    handlers.current?.onError(message);
  };

  const onMessage = (e: WebViewMessageEvent) => {
    const m = JSON.parse(e.nativeEvent.data) as { t: string; d?: string | string[] };
    if (m.t === 'ready') {
      ready.current?.resolve();
      ready.current = null;
    } else if (m.t === 'lines') {
      for (const l of m.d as string[]) handlers.current?.onLine(l);
    } else if (m.t === 'error') fail(String(m.d));
  };

  if (!page) return null;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01, overflow: 'hidden' }}
    >
      <EngineWebView
        key={page.key}
        ref={web}
        source={{ html: page.html, baseUrl: BASE_URL }}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={(r) => r.url === BASE_URL || r.url.startsWith('about:')}
        javaScriptEnabled
        incognito
        onMessage={onMessage}
        onError={(e) => fail(e.nativeEvent.description || 'The engine page failed to load.')}
        onContentProcessDidTerminate={() => fail('The system stopped the engine.')}
        onRenderProcessGone={() => fail('The system stopped the engine.')}
      />
    </View>
  );
});
