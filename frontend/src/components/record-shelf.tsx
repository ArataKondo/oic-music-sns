import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Platform, Animated, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import type { FeedPost, TodayFeed } from '../services/posts-service';
import { styles } from '../theme';
import { Heart } from './ui';
import { JacketArtwork } from './jacket-artwork';
import { ItunesLink } from './itunes-link';

function Disc() {
  return <Image accessible={false} source={require('../../assets/vinyl.png')} resizeMode="contain"
    style={{width:'100%', height:'100%'}}/>;
}

function ShelfRow({children}: {children: ReactNode}) {
  return <View>
    <View style={s.row}>{children}</View>
    <View style={s.ledge}>
      <Image accessible={false} source={require('../../assets/walnut.jpg')} resizeMode="cover"
        style={{width:'100%',height:'100%'}}/>
    </View>
  </View>;
}
function Sleeve({ post }: { post: FeedPost }) {
  return <View style={s.sleeve}>{post.track.artwork_url
    ? <JacketArtwork key={post.track.artwork_url} original={post.track.artwork_url} title={post.track.title}/>
    : <Text style={s.initial}>{post.track.title.slice(0,1)}</Text>}</View>;
}
function RecordButton({post, open, community = false, disabled = false}: {
  post?: FeedPost; open: () => void; community?: boolean; disabled?: boolean;
}) {
  const lift = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  function move(toValue: number) {
    Animated.timing(lift,{toValue,duration:reduced ? 0 : 130,useNativeDriver: Platform.OS !== 'web'}).start();
  }
  return <Pressable style={s.record} accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}}
    accessibilityLabel={post ? (community ? post.display_name+'の曲の詳細' : '自分の曲の詳細') : '曲を選ぶ'}
    onPressIn={()=>move(-12)} onPressOut={()=>move(0)} onPress={open}>
    <Animated.View pointerEvents="none" style={[s.disc,{transform:[{translateY:lift}]}]}><Disc/></Animated.View>
    <View style={s.case}>{post ? <Sleeve post={post}/> : <View style={s.sleeve}><Text style={s.initial}>＋</Text></View>}
      <View style={s.caption}>{post ? <>
      <Text numberOfLines={2} style={s.song}>{post.track.title}</Text><Text numberOfLines={1} style={s.artist}>{post.track.artist}</Text>
      <Text numberOfLines={1} style={s.owner}>{community ? post.display_name + (post.study_year ? ' · '+post.study_year+'回生' : '') : '投稿済み'}</Text>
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
    <ShelfRow>
        <RecordButton post={post} disabled={!post && (busy || remaining === 0)}
          open={() => post ? setOpenedId(post.id) : choose()} />
    </ShelfRow>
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
        <ShelfRow key={posts[row * 2]!.id}>
          {posts.slice(row * 2, row * 2 + 2).map(item =>
            <RecordButton key={item.id} post={item} community open={() => select(item.id)}/>
          )}
          {row * 2 + 1 === posts.length && <View style={s.record}/>}
        </ShelfRow>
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
  wall:{gap:12},
  song:{fontSize:15,lineHeight:19,fontWeight:'700',color:'#30241e'},
  artist:{fontSize:13,lineHeight:17,color:'#514338'},
  owner:{fontSize:12,lineHeight:16,color:'#655246',marginTop:3},
  row:{flexDirection:'row',justifyContent:'center',alignItems:'flex-end',gap:'4%',paddingHorizontal:12,paddingTop:14},
  record:{width:'48%',maxWidth:220,paddingTop:6},
  disc:{width:'94%',aspectRatio:1,alignSelf:'center'},
  case:{marginTop:'-72%',backgroundColor:'#f3eddf',borderWidth:1,borderColor:'#cfc6b7',
    boxShadow:'1px 3px 6px rgba(40,28,17,0.24)'},
  sleeve:{width:'100%',aspectRatio:1,backgroundColor:'#54483e',alignItems:'center',justifyContent:'center'},
  initial:{fontSize:32,color:'#f2e8d6'},caption:{padding:8,gap:2},
  ledge:{height:15,borderRadius:2,backgroundColor:'#624533',borderTopColor:'#ba9773',borderTopWidth:2,
    borderBottomWidth:2,borderBottomColor:'#493227',boxShadow:'0px 4px 5px rgba(50,35,24,0.25)'},
  overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(18,27,21,.46)'},
  sheet:{maxHeight:'85%',borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:'#fbf9ef',overflow:'hidden'},
  content:{padding:24,gap:10,alignItems:'center'},
  detailArt:{width:'50%',maxWidth:190,aspectRatio:1,marginVertical:10},
  detailCover:{position:'absolute',width:'58%',right:-15,bottom:0},
  like:{flexDirection:'row',gap:8,alignItems:'center',padding:12,borderRadius:18,backgroundColor:'#dcebdd'}
});
