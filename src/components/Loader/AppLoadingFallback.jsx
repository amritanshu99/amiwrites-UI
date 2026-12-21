import Loader from "./Loader";

const routeLoadingLabels = {
  "/radar": "Loading AmiRadar",
  "/add-blog": "Loading Create Blog",
  "/ami-pulse-settings": "Loading Ami Pulse settings",
  "/pulse-settings": "Loading Ami Pulse settings",
  "/beacon-settings": "Loading Ami Pulse settings",
  "/amibot-admin": "Loading AmiBot settings",
};

const AppLoadingFallback = ({ pathname }) => {
  return (
    <Loader
      label={routeLoadingLabels[pathname] || "Loading AmiVerse"}
      opaque
    />
  );
};

export default AppLoadingFallback;
