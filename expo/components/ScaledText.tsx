import React from 'react';
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';

/**
 * Text and TextInput that follow the phone's text-size setting up to 1.3×,
 * so larger text stays readable without breaking layouts. React 19 ignores
 * defaultProps on function components, so screens import these instead of
 * the react-native ones. A screen can still pass its own maxFontSizeMultiplier.
 */
export const MAX_FONT_SCALE = 1.3;

export const Text = React.forwardRef<RNText, TextProps>(function ScaledText(props, ref) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />;
});
export type Text = RNText;

export const TextInput = React.forwardRef<RNTextInput, TextInputProps>(function ScaledTextInput(props, ref) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />;
});
export type TextInput = RNTextInput;
