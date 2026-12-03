import type { CefrLevel, Topic } from '../types';

export interface TopicRepository {
  /** Sorted by learning-path order. */
  getAllTopics(): Promise<Topic[]>;
  getTopicById(id: string): Promise<Topic | null>;
  getTopicsByLevel(level: CefrLevel): Promise<Topic[]>;
}

