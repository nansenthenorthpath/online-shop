import { ApiError } from './api';

export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiError) {
    return (
      <div role="alert">
        Error {error.status} {error.code}: {error.message}
        {error.details !== undefined && <pre>{JSON.stringify(error.details, null, 2)}</pre>}
      </div>
    );
  }
  return <div role="alert">Error: {error instanceof Error ? error.message : String(error)}</div>;
}

export function Pager(props: {
  page: number;
  limit: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(props.total / props.limit));
  return (
    <div className="row">
      <button disabled={props.page <= 1} onClick={() => props.onChange(props.page - 1)}>Previous</button>
      <span>Page {props.page} of {pages} ({props.total} total)</span>
      <button disabled={props.page >= pages} onClick={() => props.onChange(props.page + 1)}>Next</button>
    </div>
  );
}
