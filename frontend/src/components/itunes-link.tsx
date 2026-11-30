import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { styles } from '../theme';
export function ItunesLink({url}: {url?: string | null}) {
  const [error,setError]=useState(false);
  if(!url || !/^https:\/\/(?:music|itunes)\.apple\.com\//.test(url)) return null;
  return <View style={{gap:4,padding:4}}>
    <Pressable accessibilityRole="link" accessibilityLabel="iTunes Storeで曲を見る" onPress={() => {
      setError(false); void Linking.openURL(url).catch(()=>setError(true));
    }} style={{minHeight:44,alignSelf:'flex-start',justifyContent:'center'}}>
      <Text style={[styles.muted, {textDecorationLine: 'underline'}]}>iTunes Storeで曲を見る</Text>
    </Pressable>
    {error && <Text style={styles.muted}>iTunesを開けませんでした。もう一度お試しください。</Text>}
  </View>;
}
