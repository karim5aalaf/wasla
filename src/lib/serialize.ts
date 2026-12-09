import type { Message } from "@/db/schema";

export interface MessageDTO {
  id: number;
  role: Message["role"];
  kind: Message["kind"];
  body: string;
  imageUrl: string | null;
  audioUrl: string | null;
  status: Message["status"];
  error: string | null;
  createdAt: number;
}

export function messageDTO(m: Message): MessageDTO {
  return {
    id: m.id,
    role: m.role,
    kind: m.kind,
    body: m.body,
    imageUrl: m.imageUrl,
    audioUrl: m.audioUrl,
    status: m.status,
    error: m.error,
    createdAt: m.createdAt.getTime(),
  };
}
