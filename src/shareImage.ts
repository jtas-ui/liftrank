import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

// The browser preview cannot take a picture of a view; the phone uses shareImage.native.ts.
export const canShareImage = false;

export async function shareViewAsImage(_view: RefObject<ComponentRef<typeof View> | null>): Promise<void> {
  throw new Error('Sharing a picture works on the phone only.');
}
