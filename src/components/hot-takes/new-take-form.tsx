"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/style-utils";

const MAX_LENGTH = 280;

interface NewTakeFormProps {
  onSubmit: (content: string) => void;
  isSubmitting: boolean;
}

export function NewTakeForm({ onSubmit, isSubmitting }: NewTakeFormProps) {
  const [content, setContent] = useState("");

  const charCount = content.length;
  const isOverLimit = charCount > MAX_LENGTH;
  const isEmpty = content.trim().length === 0;
  const canSubmit = !isEmpty && !isOverLimit && !isSubmitting;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    onSubmit(content.trim());
    setContent("");
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="relative">
        <Textarea
          placeholder="What's your hot take?"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className={cn(
            "min-h-[80px] resize-none pr-16",
            isOverLimit && "border-destructive focus-visible:ring-destructive",
          )}
          disabled={isSubmitting}
        />
        <span
          className={cn(
            "absolute right-3 bottom-2 text-muted-foreground text-xs tabular-nums",
            isOverLimit && "text-destructive",
          )}
        >
          {charCount}/{MAX_LENGTH}
        </span>
      </div>

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={!canSubmit}
          className="bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600"
        >
          {isSubmitting ? "Posting..." : "Post Take"}
        </Button>
      </div>
    </form>
  );
}
