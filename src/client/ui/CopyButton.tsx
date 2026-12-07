// A button that copies a piece of text and says so for a moment.

import { Button } from '@cloudflare/kumo/components/button';
import { Check, Copy } from '@phosphor-icons/react';
import { useState } from 'react';

export function CopyButton({ text, label, done, variant = 'secondary', className = 'wide' }: {
  text: string;
  label: string;
  done: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant={variant}
      size="lg"
      className={className}
      icon={copied ? <Check size={22} weight="bold" /> : <Copy size={22} weight="bold" />}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}
    >
      {copied ? done : label}
    </Button>
  );
}
