import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';

/** The room kept between the focused field and the keyboard's top. */
const MARGIN = 16;

/**
 * Android neither shrinks a long screen above the keyboard nor scrolls it to the field the keyboard covers. While the
 * keyboard is open, `inset` gives the content room below its end, and the screen scrolls by what the focused field
 * overlaps the keyboard. Add `inset` to the content's bottom padding and pass `onScroll` to the ScrollView.
 */
export function useKeyboardScroll(scroller: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const offset = useRef(0);
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', event => {
      setInset(event.endCoordinates.height);
      // After the room is laid out, so the scroll is not cut short at the old end.
      requestAnimationFrame(() => TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _width, height) => {
        const overlap = y + height + MARGIN - event.endCoordinates.screenY;
        if (overlap > 0) scroller.current?.scrollTo({ y: offset.current + overlap, animated: true });
      }));
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setInset(0));
    return () => { shown.remove(); hidden.remove(); };
  }, [scroller]);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => { offset.current = event.nativeEvent.contentOffset.y; };
  return { inset, onScroll };
}
