declare module "heic-decode" {
  interface ImageHeic {
    width: number;
    height: number;
    decode(): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  }
  interface Decodeur {
    all(options: { buffer: Uint8Array }): Promise<ImageHeic[] & { dispose(): void }>;
  }
  const decoder: Decodeur;
  export default decoder;
}
