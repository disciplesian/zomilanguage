import { createFileRoute } from "@tanstack/react-router";

import Translate, { validateTranslateSearch } from "@/pages/Translate";

export const Route = createFileRoute("/")({ validateSearch: validateTranslateSearch, component: Translate });
