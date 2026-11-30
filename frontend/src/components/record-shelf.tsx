import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Defs, Stop, LinearGradient } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import type { FeedPost, TodayFeed } from '../services/posts-service';
import { styles } from '../theme';
import { Heart } from './ui';
import { JacketArtwork } from './jacket-artwork';
import { ItunesLink } from './itunes-link';

function Disc() {
  return <Svg width="100%" height="100%" viewBox="0 0 100 100" accessible={false}>
    <Defs><LinearGradient id="vinyl" x2="100%" y2="70%"><Stop offset="0" stopColor="#171819"/><Stop offset="35%" stopColor="#535452"/><Stop offset="55%" stopColor="#181918"/><Stop offset="1" stopColor="#393836"/></LinearGradient></Defs>
    <Circle cx="50" cy="50" r="49" fill="url(#vinyl)"/>
    {[26,30,34,38,42,46].map(r => <Circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#777" opacity={0.4} strokeWidth={0.45}/>)}
    <Circle cx="50" cy="50" r="17" fill="#dca066"/><Circle cx="50" cy="50" r="2" fill="#202420"/>
  </Svg>;
}
function Sleeve({ post }: { post: FeedPost }) {
  return <View style={s.sleeve}>{post.track.artwork_url
    ? <JacketArtwork key={post.track.artwork_url} original={post.track.artwork_url} title={post.track.title}/>
    : <Text style={s.initial}>{post.track.title.slice(0,1)}</Text>}</View>;
}
function RecordButton({post, open, disabled = false}: {
  post?: FeedPost; open: () => void; disabled?: boolean;
}) {
  const lift = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  function move(toValue: number) {
    Animated.timing(lift,{toValue,duration:reduced ? 0 : 130,useNativeDriver:true}).start();
  }
  return <Pressable style={s.record} accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
    accessibilityLabel={post ? '自分の曲の詳細' : '曲を選ぶ'}
    onPressIn={()=>move(-12)} onPressOut={()=>move(0)} onPress={open}>
    <Animated.View pointerEvents="none" style={[s.disc,{transform:[{translateY:lift}]}]}><Disc/></Animated.View>
    <View style={s.case}>{post ? <Sleeve post={post}/> : <View style={s.sleeve}><Text style={s.initial}>＋</Text></View>}
      <View style={s.caption}>{post ? <>
      <Text style={styles.heading}>{post.track.title}</Text><Text style={styles.muted}>{post.track.artist}</Text>
      <Text style={styles.text}>投稿済み</Text>
      </> : <Text style={styles.heading}>曲を選ぶ</Text>}
    </View></View>
  </Pressable>;
}
function RecordDetails({post, heading, close, children}: {
  post: FeedPost; heading: string; close: () => void; children?: ReactNode;
}) {
  const reduced = useReducedMotion();
  return <Modal transparent animationType={reduced?'none':'slide'} onRequestClose={close}>
      <View style={s.overlay} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="詳細を閉じる" onPress={close}/>
        <SafeAreaView edges={['bottom','left','right']} style={s.sheet} onAccessibilityEscape={close}>
          <ScrollView contentContainerStyle={s.content}>
            <Text style={styles.heading}>{heading}</Text>
            <View style={s.detailArt}><Disc/><View style={s.detailCover}><Sleeve post={post}/></View></View>
            <Text style={styles.title}>{post.track.title}</Text><Text style={styles.text}>{post.track.artist}</Text>
            <ItunesLink url={post.track.external_url}/>
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>;
}

export function OwnRecordShelf({post, remaining, busy, choose}: {
  post?: FeedPost; remaining: number; busy: boolean; choose: () => void;
}) {
  const [openedId, setOpenedId] = useState<string | null>(null);
  return <View style={{gap: 8}}>
    <Text accessibilityRole="header" style={styles.heading}>あなたの今日の1曲</Text>
    {!post && <Text style={styles.muted}>今日の投稿 あと{remaining}回</Text>}
    <View>
      <View style={[s.row, {justifyContent: 'center'}]}>
        <RecordButton post={post} disabled={!post && (busy || remaining === 0)}
          open={() => post ? setOpenedId(post.id) : choose()} />
      </View>
      <View style={s.ledge}/>
    </View>
    {post && openedId === post.id &&
      <RecordDetails post={post} heading="あなたの今日の1曲" close={() => setOpenedId(null)} />}
  </View>;
}

export function RecordWall({feed, ownId, busy, toggleLike, error, retry}: {
  feed: TodayFeed; ownId: string; busy:boolean; toggleLike:(post:FeedPost)=>void; error:string; retry:()=>void;
}) {
  const [id, select] = useState<string|null>(null);
  const [notice,setNotice] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const posts = feed.posts.filter(p=>p.author_id!==ownId);
  const post = posts.find(p=>p.id===id);
  const liked = !!post && feed.likes.some(l=>l.post_id===post.id);
  useEffect(()=>{if(id && !post) select(null);},[id,post]);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function close(){clearTimeout(timer.current);setNotice(false);select(null);}
  function like(){
    if (!post || busy) return;
    if(!liked && feed.remaining_likes===0){
      clearTimeout(timer.current);setNotice(true);timer.current=setTimeout(()=>setNotice(false),3000);
    }
    toggleLike(post);
  }
  return <View style={{gap:16}}>
    {posts.length > 0 && <View style={s.wall}>
      {Array.from({ length: Math.ceil(posts.length / 2) }, (_, row) => (
        <View key={posts[row * 2]!.id}>
          <View style={s.bay}>
            {posts.slice(row * 2, row * 2 + 2).map(item => (
              <Pressable key={item.id} accessibilityRole="button"
                accessibilityLabel={item.display_name + 'の曲の詳細'} onPress={() => select(item.id)}
                style={({pressed}) => [s.wallItem, pressed && { opacity: 0.84 }]}>
                <View style={s.album}>
                  <View style={s.exposedDisc}><Disc/></View>
                  <View style={s.jacket}><Sleeve post={item}/></View>
                </View>
                <View style={s.ticket}>
                  <Text numberOfLines={2} style={s.song}>{item.track.title}</Text>
                  <Text numberOfLines={1} style={s.artist}>{item.track.artist}</Text>
                  <Text numberOfLines={1} style={s.owner}>{item.display_name}{item.study_year ? ' · '+item.study_year+'回生' : ''}</Text>
                </View>
              </Pressable>
            ))}
            {row * 2 + 1 === posts.length && <View style={s.wallItem}/>}
          </View>
          <View style={s.plank}>
            <Svg accessible={false} width="100%" height="100%" viewBox="0 0 360 14" preserveAspectRatio="none">
              <Path d="M0 3 Q54 6 108 4 T208 4 T360 3 M0 9 Q85 6 154 9 T280 10 T360 8 M65 9 Q90 4 118 8 T157 9" fill="none" stroke="#5e3929" strokeWidth="0.8" opacity={0.55}/>
            </Svg>
          </View>
        </View>
      ))}
    </View>}
    {post && <RecordDetails post={post} heading={post.display_name+'さんの今日の1曲'} close={close}>
            {feed.friends.some(f=>f.user_id===post.author_id) && <Text style={styles.muted}>友達</Text>}
            <Text style={styles.muted}>いいね あと{feed.remaining_likes}回</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={post.display_name+'の曲に'+(liked?'いいねを取り消す':'いいね')}
              disabled={busy} accessibilityState={{disabled:busy,selected:liked}} style={s.like} onPress={like}>
              <Heart liked={liked}/><Text style={styles.text}>{liked?'取り消す':'いいね'}</Text>
            </Pressable>
            {notice && <Text accessibilityRole="alert">今日のいいねは使い切りました。</Text>}
            {!!error && <View><Text accessibilityRole="alert">{error}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={retry}><Text style={s.like}>いいねの処理を再試行</Text></Pressable></View>}
    </RecordDetails>}
  </View>;
}
const s=StyleSheet.create({
  wall:{backgroundColor:'#443228',borderColor:'#79523a',borderWidth:5,borderRadius:6,overflow:'hidden'},
  bay:{flexDirection:'row',alignItems:'stretch',gap:12,paddingHorizontal:10,paddingTop:18,
    backgroundColor:'#49372d',borderTopWidth:5,borderTopColor:'#352820'},
  wallItem:{flex:1,minWidth:0,justifyContent:'flex-end'},
  album:{width:'100%',maxWidth:235,aspectRatio:1.12,alignSelf:'center'},
  exposedDisc:{position:'absolute',right:0,top:0,width:'84%',aspectRatio:1},
  jacket:{position:'absolute',left:0,bottom:0,width:'84%',aspectRatio:1,borderWidth:1,
    borderColor:'#c5ae93',boxShadow:'2px 3px 5px rgba(18,12,8,0.48)'},
  ticket:{backgroundColor:'#f1e7d3',paddingHorizontal:7,paddingVertical:6,marginTop:4,
    borderLeftWidth:2,borderLeftColor:'#c8b79d'},
  song:{fontSize:15,lineHeight:19,fontWeight:'700',color:'#30241e'},
  artist:{fontSize:13,lineHeight:17,color:'#514338'},
  owner:{fontSize:12,lineHeight:16,color:'#655246',marginTop:3},
  plank:{height:15,backgroundColor:'#a27652',borderTopWidth:3,borderTopColor:'#cfaa80',
    borderBottomWidth:2,borderBottomColor:'#68452e'},
  row:{flexDirection:'row',justifyContent:'space-between',alignItems:'flex-end',paddingHorizontal:6},
  record:{width:'48%',paddingTop:14},
  disc:{width:'94%',aspectRatio:1,alignSelf:'center'},
  case:{marginTop:'-58%',backgroundColor:'#faf7ec',borderWidth:1,borderColor:'#ded7c6'},
  sleeve:{width:'100%',aspectRatio:1,backgroundColor:'#72988b',alignItems:'center',justifyContent:'center'},
  initial:{fontSize:34,color:'#fff'},caption:{padding:7,gap:2},
  ledge:{height:9,borderRadius:2,backgroundColor:'#c69a64',borderTopColor:'#e9c99b',borderTopWidth:3},
  overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(18,27,21,.46)'},
  sheet:{maxHeight:'85%',borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:'#fbf9ef',overflow:'hidden'},
  content:{padding:24,gap:10,alignItems:'center'},
  detailArt:{width:'50%',maxWidth:190,aspectRatio:1,marginVertical:10},
  detailCover:{position:'absolute',width:'58%',right:-15,bottom:0},
  like:{flexDirection:'row',gap:8,alignItems:'center',padding:12,borderRadius:18,backgroundColor:'#dcebdd'}
});
