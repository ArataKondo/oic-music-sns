import { PixelRatio } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { JacketArtwork } from '../src/components/jacket-artwork';

const original = 'https://is1-ssl.mzstatic.com/image/thumb/Album/100x100bb.jpg?rev=1';
test('selects a size for the display and falls back if the CDN rejects it', async () => {
  const ui = await render(<JacketArtwork original={original} title="Blue"/>);
  await fireEvent(ui.getByTestId('jacket-frame'), 'layout', {nativeEvent:{layout:{width:450 / PixelRatio.get()}}});
  const image = () => ui.getByLabelText('Blueのジャケット');
  expect(image().props.source.uri).toBe(original.replace('100x100','600x600'));
  await fireEvent(image(), 'error');
  expect(image().props.source.uri).toBe(original);
  await fireEvent(image(), 'error');
  expect(ui.getByText('B')).toBeTruthy();
});
test.each(['https://example.com/100x100bb.jpg', 'https://is1.mzstatic.com/image.jpg?next=/100x100bb.jpg'])(
  'retains other artwork URLs (%s)', async uri => {
    const ui = await render(<JacketArtwork title="Blue" original={uri}/>);
    await fireEvent(ui.getByTestId('jacket-frame'), 'layout', {nativeEvent:{layout:{width:170}}});
    expect(ui.getByLabelText('Blueのジャケット').props.source.uri).toBe(uri);
  });
