import StudioLoader from "./StudioLoader";

export default function Loader({ label = "Loading", variant = "page" }) {
  return <StudioLoader label={label} variant={variant} />;
}
