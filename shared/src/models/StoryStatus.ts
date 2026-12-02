import {type StepResults} from './StepResults.js';
import {type ScenarioStatus} from './ScenarioStatus.js';

/**
 * Interface of a report - Details to Story executed
 */
export interface StoryStatus {

	/**
   * Story id of the executed test
   */
	storyId: string;

	/**
   * Status if the test was successful or not
   */
	status: boolean;

	/**
   * Status / execution result all executed steps in this Story
   */
	storyStepResults: StepResults;

	/**
   * Details to all the Scenarios executed in this Report
   */
	scenarioStatuses: ScenarioStatus[];
}
