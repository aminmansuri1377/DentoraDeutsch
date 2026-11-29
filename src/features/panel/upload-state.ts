import { createContext } from "react";
export const CourseUploadState = createContext<
  ((change: number) => void) | undefined
>(undefined);
