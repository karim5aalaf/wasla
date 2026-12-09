ALTER TABLE `conversations` ADD `handoff_at` integer;--> statement-breakpoint
ALTER TABLE `conversations` ADD `reminded_at` integer;--> statement-breakpoint
ALTER TABLE `messages` ADD `audio_url` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `kind` text DEFAULT 'text' NOT NULL;