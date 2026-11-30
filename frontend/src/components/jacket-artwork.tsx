import { useState } from 'react';
import { Image, PixelRatio, StyleSheet, Text, View } from 'react-native';

function artworkForWidth(original: string, pixels: number) {
  // Only resize Apple's dimensioned thumbnails. Keep URL parameters and crop mode.
  if (!/^https:\/\/(?:[a-z0-9-]+\.)+mzstatic\.com\//i.test(original)) return original;
  const size = pixels <= 300 ? 300 : pixels <= 600 ? 600 : 1200;
  const pathEnd = original.search(/[?#]/);
  const path = pathEnd < 0 ? original : original.slice(0, pathEnd);
  const suffix = original.slice(path.length);
  return path.replace(/\/100x100(?=[a-z0-9-]*\.(?:jpg|jpeg|png|webp)$)/i, '/' + size + 'x' + size) + suffix;
}

export function JacketArtwork({original, title}: { original: string; title: string }) {
  const [pixels, setPixels] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const preferred = artworkForWidth(original, pixels);
  const uri = failed.includes(preferred) ? original : preferred;
  return <View testID="jacket-frame" style={sheet.frame} onLayout={({nativeEvent}) => {
    setPixels(PixelRatio.getPixelSizeForLayoutSize(nativeEvent.layout.width));
  }}>
    {pixels > 0 && (failed.includes(uri)
      ? <Text style={sheet.initial}>{title.slice(0,1)}</Text>
      : <Image key={uri} accessibilityLabel={title+'のジャケット'} source={{uri}} resizeMode="cover"
          style={StyleSheet.absoluteFill} onError={() => setFailed(previous =>
            previous.includes(uri) ? previous : [...previous, uri])}/>)}
  </View>;
}
const sheet = StyleSheet.create({
  frame: {...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center'},
  initial: {fontSize: 34, color: '#fff'},
});
