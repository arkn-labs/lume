-- Turnos cortados pelo limite de tempo do lease ganham o estado próprio 'timeout',
-- separado do 'cancelled' (parada pedida pela pessoa) e do 'failed'.
ALTER TABLE agent_trace DROP CONSTRAINT agent_trace_status_check;
ALTER TABLE agent_trace ADD CONSTRAINT agent_trace_status_check
  CHECK(status IN ('running','completed','halted','failed','cancelled','timeout'));
