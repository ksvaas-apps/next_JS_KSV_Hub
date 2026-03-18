import { useState, useCallback } from 'react';

interface TaskInput {
  client_id: string | number;
  service_id: string | number;
  assigned_to_id: string | number;
  status_id: string | number;
  target_date: string;
  subject: string;
  description: string;
  mail_id?: number;
  message_id?: string;
  parent_task_id?: number | null;
  fin_year?: string | null;
  period?: string | null;
}

interface TaskUpdateInput {
  task_id: number;
  assigned_to_id?: string | number;
  status_id?: string | number;
  target_date?: string;
  subject?: string;
  description?: string;
  fin_year?: string | null;
  period?: string | null;
}

interface UseTaskManagementResult {
  createTask: (taskData: TaskInput) => Promise<any>;
  updateTask: (taskData: TaskUpdateInput) => Promise<any>;
  addTaskUpdate: (taskId: number, subject: string, description: string) => Promise<any>;
  loading: boolean;
  error: string | null;
}

/**
 * Custom hook for managing tasks (create, update, log updates)
 * Routes through GraphQL API
 */
export const useTaskManagement = (): UseTaskManagementResult => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createTask = useCallback(async (taskData: TaskInput) => {
    setLoading(true);
    setError(null);

    try {
      const mutation = `
mutation InsertTask($objects: [task_task_t_insert_input!]!) {
  insert_task_task_t(objects: [$objects]) {
    returning {
      task_id
      subject
      created_by
    }
  }
}
      `;

      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: mutation,
          variables: {
            objects: {
              client_id: Number(taskData.client_id),
              service_id: Number(taskData.service_id),
              assigned_to_id: Number(taskData.assigned_to_id),
              status_id: Number(taskData.status_id),
              target_date: taskData.target_date,
              subject: taskData.subject,
              description: taskData.description,
              parent_task_id: taskData.parent_task_id ? Number(taskData.parent_task_id) : null,
              fin_year: taskData.fin_year || null,
              period: taskData.period || null,
              created_by: taskData.assigned_to_id, // Assuming current user
              last_updated_by: taskData.assigned_to_id,
            },
          },
        }),
      });

      const result = await response.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || 'Failed to create task');
      }

      return result.data?.insert_task_task_t?.returning?.[0];
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Task creation failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateTask = useCallback(async (taskData: TaskUpdateInput) => {
    setLoading(true);
    setError(null);

    try {
      const mutation = `
mutation UpdateTask($task_id: Int!, $set: task_task_t_set_input!) {
  update_task_task_t_by_pk(pk_columns: {task_id: $task_id}, _set: $set) {
    task_id
    subject
  }
}
      `;

      const setInput: any = {};
      if (taskData.assigned_to_id !== undefined) setInput.assigned_to_id = Number(taskData.assigned_to_id);
      if (taskData.status_id !== undefined) setInput.status_id = Number(taskData.status_id);
      if (taskData.target_date !== undefined) setInput.target_date = taskData.target_date;
      if (taskData.subject !== undefined) setInput.subject = taskData.subject;
      if (taskData.description !== undefined) setInput.description = taskData.description;
      if (taskData.fin_year !== undefined) setInput.fin_year = taskData.fin_year;
      if (taskData.period !== undefined) setInput.period = taskData.period;
      setInput.last_updated_by = taskData.assigned_to_id || 1;

      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: mutation,
          variables: {
            task_id: taskData.task_id,
            set: setInput,
          },
        }),
      });

      const result = await response.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || 'Failed to update task');
      }

      return result.data?.update_task_task_t_by_pk;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Task update failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const addTaskUpdate = useCallback(async (taskId: number, subject: string, description: string) => {
    setLoading(true);
    setError(null);

    try {
      const mutation = `
mutation InsertTaskUpdate($objects: [task_task_update_t_insert_input!]!) {
  insert_task_task_update_t(objects: $objects) {
    returning {
      task_update_id
    }
  }
}
      `;

      const response = await fetch('/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: mutation,
          variables: {
            objects: {
              task_id: taskId,
              u_sub: subject,
              u_desc: description,
              created_by: 1, // Should be from context
            },
          },
        }),
      });

      const result = await response.json();

      if (result.errors) {
        throw new Error(result.errors[0]?.message || 'Failed to add task update');
      }

      return result.data?.insert_task_task_update_t?.returning?.[0];
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      console.error('Task update insert failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { createTask, updateTask, addTaskUpdate, loading, error };
};
