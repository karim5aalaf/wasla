import type { Message } from "@/db/schema";

export interface MessageDTO {
  id: number;
  role: Message["role"];
  body: string;
  imageUrl: string | null;
  status: Message["status"];
  error: string | null;
  createdAt: number;
}

export function messageDTO(m: Message): MessageDTO {
  return {
    id: m.id,
    role: m.role,
    body: m.body,
    imageUrl: m.imageUrl,
    status: m.status,
    error: m.error,
    createdAt: m.createdAt.getTime(),
  };
}
