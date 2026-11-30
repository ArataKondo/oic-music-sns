import { Image, Text, View } from 'react-native';
import type { PostTrack } from '../services/posts-service';
import { ItunesLink } from './itunes-link';
import { styles } from '../theme';
export function RegisteredTrack({ track, hideLink = false }: { track: PostTrack; hideLink?: boolean }) {
  return <View style={{gap:8, width:'100%', minWidth:0, flexShrink:1}}><View style={[styles.row, { width:'100%', minWidth:0 }]}>
    {track.artwork_url && <Image accessibilityLabel={`${track.title}のジャケット`} source={{ uri: track.artwork_url }} style={{ width: 52, height: 52, borderRadius: 10, flexShrink: 0 }} />}
    <View style={{ flex: 1, minWidth: 0 }}><Text style={[styles.heading, {flexShrink:1}]}>{track.title}</Text><Text style={[styles.muted, {flexShrink:1}]}>{track.artist}</Text></View>
  </View>{!hideLink && <ItunesLink url={track.external_url} />}</View>;
}
