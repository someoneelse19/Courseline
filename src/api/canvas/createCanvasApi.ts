// createCanvasApi: every Canvas endpoint in one object, gathered from the topic files beside this one.
import { createClient, type ClientConfig } from '../client';
import { accountApi } from './account';
import { accountSettingsApi } from './accountSettings';
import { assignmentsApi } from './assignments';
import { calendarApi } from './calendar';
import { coursesApi } from './courses';
import { discussionsApi } from './discussions';
import { messagesApi } from './messages';
import { modulesApi } from './modules';
import { peopleApi } from './people';
import { quizzesApi } from './quizzes';

export function createCanvasApi(config: ClientConfig) {
  const client = createClient(config);
  return {
    ...coursesApi(client),
    ...assignmentsApi(client),
    ...modulesApi(client),
    ...messagesApi(client),
    ...peopleApi(client),
    ...discussionsApi(client),
    ...accountApi(client),
    ...accountSettingsApi(client),
    ...calendarApi(client),
    ...quizzesApi(client),
  };
}

export type CanvasApi = ReturnType<typeof createCanvasApi>;
