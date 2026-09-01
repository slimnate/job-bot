/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as appSettings from "../appSettings.js";
import type * as crons from "../crons.js";
import type * as evaluators from "../evaluators.js";
import type * as postingApplication from "../postingApplication.js";
import type * as postingArchive from "../postingArchive.js";
import type * as postingCoverLetters from "../postingCoverLetters.js";
import type * as postingQuestions from "../postingQuestions.js";
import type * as postingTypeValidators from "../postingTypeValidators.js";
import type * as postings from "../postings.js";
import type * as postingsListHelpers from "../postingsListHelpers.js";
import type * as postingsListPage from "../postingsListPage.js";
import type * as ranking from "../ranking.js";
import type * as rankingLlmCatalog from "../rankingLlmCatalog.js";
import type * as rankingMigrate from "../rankingMigrate.js";
import type * as rankingPersist from "../rankingPersist.js";
import type * as rankingScorePosting from "../rankingScorePosting.js";
import type * as rankingValidators from "../rankingValidators.js";
import type * as runConfig from "../runConfig.js";
import type * as runLogs from "../runLogs.js";
import type * as runPresets from "../runPresets.js";
import type * as runs from "../runs.js";
import type * as schedules from "../schedules.js";
import type * as scrapeRunPostingsHelpers from "../scrapeRunPostingsHelpers.js";
import type * as sourceContract from "../sourceContract.js";
import type * as sourcePresets from "../sourcePresets.js";
import type * as sources from "../sources.js";
import type * as workerScheduler from "../workerScheduler.js";
import type * as workerSettingsEnv from "../workerSettingsEnv.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  appSettings: typeof appSettings;
  crons: typeof crons;
  evaluators: typeof evaluators;
  postingApplication: typeof postingApplication;
  postingArchive: typeof postingArchive;
  postingCoverLetters: typeof postingCoverLetters;
  postingQuestions: typeof postingQuestions;
  postingTypeValidators: typeof postingTypeValidators;
  postings: typeof postings;
  postingsListHelpers: typeof postingsListHelpers;
  postingsListPage: typeof postingsListPage;
  ranking: typeof ranking;
  rankingLlmCatalog: typeof rankingLlmCatalog;
  rankingMigrate: typeof rankingMigrate;
  rankingPersist: typeof rankingPersist;
  rankingScorePosting: typeof rankingScorePosting;
  rankingValidators: typeof rankingValidators;
  runConfig: typeof runConfig;
  runLogs: typeof runLogs;
  runPresets: typeof runPresets;
  runs: typeof runs;
  schedules: typeof schedules;
  scrapeRunPostingsHelpers: typeof scrapeRunPostingsHelpers;
  sourceContract: typeof sourceContract;
  sourcePresets: typeof sourcePresets;
  sources: typeof sources;
  workerScheduler: typeof workerScheduler;
  workerSettingsEnv: typeof workerSettingsEnv;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
