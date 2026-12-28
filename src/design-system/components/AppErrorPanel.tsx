'use client';
import { RetryErrorState } from './Feedback';
import { Container } from './Layout';

export default function AppErrorPanel({message,onRetry}: {message: string; onRetry: () => void}) {
  return <Container className="py-12">
      <RetryErrorState title="Something went wrong" message={message} onRetry={onRetry} />
    </Container>;
}
