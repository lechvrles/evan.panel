import React from "react";
import { splitMentions } from "@/lib/mentions";

export default function MentionText({ text, employees = [] }) {
  const parts = splitMentions(text, employees);
  if (parts.length === 1 && !parts[0].mention) return <>{text}</>;

  return (
    <>
      {parts.map((part, index) =>
        part.mention ? (
          <span
            key={index}
            className="rounded bg-primary/10 px-0.5 font-semibold text-primary"
          >
            {part.text}
          </span>
        ) : (
          <React.Fragment key={index}>{part.text}</React.Fragment>
        )
      )}
    </>
  );
}
