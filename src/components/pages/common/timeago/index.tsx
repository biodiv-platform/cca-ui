import { formatTimeStampFromUTC } from "@utils/date";

export default function TimeAgo({ value }) {
  if (!value) return null;

  return <>{formatTimeStampFromUTC(value)}</>;
}
