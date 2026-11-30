import { useMemo, useState } from 'react';
import { Linking, TurboModuleRegistry, useWindowDimensions, View } from 'react-native';
import { Text } from '@/components/text';
import { QuietButton } from '@/components/portal/portal-kit';
import { emailDocument, FRAME_MAX, frameHeight, linkDecision, MEASURE_SCRIPT } from '@/lib/email-html';
import { useColors } from '@/lib/theme';

// A build made before react-native-webview has no RNCWebViewModule, and importing the package there throws, so it is
// only loaded when the module is in the build. Without it the reader keeps showing the message's text.
const webview = TurboModuleRegistry.get('RNCWebViewModule') ? (require('react-native-webview') as typeof import('react-native-webview')) : null;

/** Whether this build can show a message's HTML; older builds show its text. */
export const canShowEmailHtml = () => Boolean(webview);

/** The frame's share of the screen until the page reports its height; if it never does, the page scrolls inside it. */
const FRAME_SHARE = 0.6;
const FRAME_MIN = 240;
/** An array, not the string 'none': Android hands the prop to Fabric as is, and a string there aborts the app. */
const DATA_DETECTORS_OFF: ['none'] = ['none'];

/** Taps inside the message: the page itself loads, http(s), mailto and tel open outside the app, the rest is refused. */
function onRequest({ url }: { url: string }) {
  const decision = linkDecision(url);
  if (decision === 'open') Linking.openURL(url).catch(() => undefined);
  return decision === 'load';
}

/**
 * The message as its sender designed it, as the web's sandboxed frame: the markup is filtered, the page's policy blocks
 * every script it carries and remote loads, the WebView runs with storage, cookies and file access off, and links open
 * outside the app. Remote images stay blocked (they can report that the message was read) until the person asks.
 * JavaScript is on only for the app's measuring script, so the frame grows to the message's height and the
 * conversation scrolls as one, as on the web.
 */
export function EmailFrame({ html, title }: { html: string; title: string }) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  // Images are allowed for the message the person allowed them on; another message starts blocked again.
  const [imagesAllowedFor, setImagesAllowedFor] = useState<string | null>(null);
  const showImages = imagesAllowedFor === html;
  // The page's height as the measuring script reports it; until then (or if it never does) the page scrolls inside.
  const [measured, setMeasured] = useState<number | null>(null);
  const scrollsInside = measured === null || measured >= FRAME_MAX;
  const { document, remote } = useMemo(() => emailDocument(html, showImages), [html, showImages]);
  if (!webview) return null;
  const { WebView } = webview;
  return (
    <View style={{ gap: 8 }}>
      {remote && !showImages ? (
        <View style={{ gap: 2 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Imagens externas bloqueadas para proteger sua privacidade.</Text>
          <QuietButton bare label="Mostrar imagens" onPress={() => setImagesAllowedFor(html)} />
        </View>
      ) : null}
      <WebView accessibilityLabel={title} source={{ html: document }} originWhitelist={['*']} onShouldStartLoadWithRequest={onRequest}
        javaScriptEnabled injectedJavaScript={MEASURE_SCRIPT} onMessage={event => { const next = frameHeight(event.nativeEvent.data); if (next) setMeasured(next); }}
        javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false} domStorageEnabled={false}
        allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} incognito cacheEnabled={false}
        thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false} mixedContentMode="never" geolocationEnabled={false}
        allowsLinkPreview={false} dataDetectorTypes={DATA_DETECTORS_OFF} mediaPlaybackRequiresUserAction
        nestedScrollEnabled={scrollsInside} showsVerticalScrollIndicator={scrollsInside} style={{ height: measured ?? Math.max(FRAME_MIN, Math.round(height * FRAME_SHARE)), backgroundColor: '#fff' }} />
    </View>
  );
}
