-- ============================================================
-- Function: task.assign_validation_task
--
-- Loops over ALL unassigned rows in task.validation_queue and
-- for each one:
--   1. Clones the source task into task.task_t
--   2. Marks the queue row as assigned
--   3. Logs the assignment in task.task_update_t
--   4. Returns (new_task_id, source_task_id, assigned_to_id)
--      as one row per processed queue entry
--
-- No input parameters – processes the entire unassigned queue.
-- created_by is taken from each queue row.
-- ============================================================
drop function if exists task.assign_validation_task();
CREATE OR REPLACE FUNCTION task.assign_validation_task()
RETURNS TABLE (
    out_new_task_id     integer,
    out_source_task_id  bigint,
    out_assigned_to_id  integer
)
LANGUAGE plpgsql
AS $$
DECLARE
    rec             RECORD;
    v_new_task_id   integer;
    v_emp_id        integer;
    v_status_id     integer;
BEGIN
    -- Resolve status LOV once before the loop
    SELECT lov_id
      INTO v_status_id
      FROM common.lov_t
     WHERE field_name = 'Task Status'
       AND value      = 'First Validation'
     LIMIT 1;

    -- Loop over every unassigned queue entry ordered by priority
    FOR rec IN
        SELECT q.id,
               q.source_task_id
          FROM task.validation_queue q
         WHERE q.assigned = FALSE
         ORDER BY q.priority
         FOR UPDATE SKIP LOCKED
    LOOP
        -- Step 1: Clone source task into task_t
        INSERT INTO task.task_t (
            client_id,
            service_id,
            target_date,
            parent_task_id,
            assigned_to_id,
            fin_year,
            period,
            status_id,
            subject,
            description,
            created_by,
            gst_reg_id,
            bill_type
        )
        SELECT
            t.client_id,
            56,
            CURRENT_DATE + INTERVAL '3 days',
            t.task_id,
            t.assigned_to_id,
            t.fin_year,
            t.period,
            v_status_id,
            'Validate Invoice Data of ' || t.subject,
            'Validate uploaded invoice data of ' || t.description,
            -1,
            t.gst_reg_id,
            t.bill_type
          FROM task.task_t t
         WHERE t.task_id = rec.source_task_id
        RETURNING task_id, assigned_to_id
             INTO v_new_task_id, v_emp_id;

        -- ----------------------------------------------------
        -- Step 2: Update queue row – mark as assigned
        -- ----------------------------------------------------
        UPDATE task.validation_queue
           SET assigned         = TRUE,
               assigned_task_id = v_new_task_id,
               assigned_id      = v_emp_id
         WHERE id = rec.id;

        -- ----------------------------------------------------
        -- Step 3: Insert task update log
        -- ----------------------------------------------------
        INSERT INTO task.task_update_t (
            task_id,
            u_sub,
            u_desc,
            created_by
        )
        VALUES (
            v_new_task_id,
            'New Task Created',
            'Validation task assigned to Assigned Person',
            -1
        );

        -- Step 4: Populate output columns and emit row
        out_new_task_id    := v_new_task_id;
        out_source_task_id := rec.source_task_id;
        out_assigned_to_id := v_emp_id;
        RETURN NEXT;

    END LOOP;
END;
$$;

-- Usage:
--   SELECT * FROM task.assign_validation_task();
