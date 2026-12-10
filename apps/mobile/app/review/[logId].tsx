import { useLocalSearchParams } from "expo-router";
import { ReviewScreen } from "../../components/ReviewScreen";

// screenbuff://review/{log id}, the same link as the website's.
export default function ReviewRoute() {
  const { logId } = useLocalSearchParams<{ logId: string }>();
  return <ReviewScreen param={logId} />;
}
