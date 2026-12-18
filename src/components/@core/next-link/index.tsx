import Link from "next/link";

export default function NextLink(props) {
  return <Link {...props} passHref={true} legacyBehavior />;
}
