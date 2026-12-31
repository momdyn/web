export function sha256(bytes: Uint8Array | string): string;
export function zip(entries: [string, unknown, { deflate?: boolean; size?: number; crc?: number; method?: number; flags?: number }?][]): Buffer<ArrayBuffer>;
export function mbdz(definition: unknown, files?: Record<string, unknown>, options?: { manifest?: object; deflate?: boolean }): Buffer<ArrayBuffer>;
export function wedge(): Buffer<ArrayBuffer>;
export function wedgeModel(name?: string): { schema: number; settings: object; components: { type: string; args: object }[] };
export function ring(): Buffer;
