"use client";
import { ErrorState } from "@/components/ui/states";
import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const forbidden = /permission/i.test(error.message);
  return (
    <ErrorState
      title={forbidden ? "You do not have access to this page" : "This page could not be loaded"}
      description={
        <>
          <p>{forbidden ? "Your role does not include this action. Ask an administrator if you need access." : "The error has been logged. Retry, and if it persists check the data source and database status."}</p>
          {error.digest ? <p className="mt-1 font-mono text-[10px]">Reference: {error.digest}</p> : null}
          {!forbidden ? <Button className="mt-4" variant="secondary" size="sm" onClick={reset}>Retry</Button> : null}
        </>
      }
    />
  );
}
