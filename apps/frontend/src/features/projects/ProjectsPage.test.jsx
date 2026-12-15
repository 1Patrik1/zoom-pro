import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectsPage } from './ProjectsPage.jsx';

afterEach(cleanup);

function renderProjects(projects = []) {
  const onCreateProject = vi.fn();
  const onUpdateProject = vi.fn();
  render(<ProjectsPage user={{ id: 'user-one', role: 'REDITEL' }} db={{ projects }} {...{ onCreateProject, onUpdateProject }} />);
  return { onCreateProject, onUpdateProject, input: screen.getByRole('spinbutton', { name: 'Poloměr GPS docházky (m)' }) };
}

describe('project radius field', () => {
  it.each([0, 0.25, 1000])('submits %s m as entered', (radius) => {
    const { input, onCreateProject } = renderProjects();
    expect(input.min).toBe('0');
    expect(input.max).toBe('1000');
    expect(screen.getByText(/Při 0 m je automatická GPS docházka vypnutá/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Název stavby'), { target: { value: 'Nová stavba' } });
    fireEvent.change(input, { target: { value: String(radius) } });
    expect(input.checkValidity()).toBe(true);
    fireEvent.submit(input.form);
    expect(onCreateProject).toHaveBeenCalledWith(expect.objectContaining({ radius }));
  });

  it.each(['-1', '1000.01', ''])('does not submit invalid input %j even if native validation is bypassed', (value) => {
    const { input, onCreateProject } = renderProjects();
    fireEvent.change(screen.getByLabelText('Název stavby'), { target: { value: 'Nová stavba' } });
    fireEvent.change(input, { target: { value } });
    expect(input.checkValidity()).toBe(false);
    fireEvent.submit(input.form);
    expect(onCreateProject).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/0 do 1000/);
  });

  it('preserves an unchanged legacy value but allows replacing it with zero', () => {
    const { input, onUpdateProject } = renderProjects([{ id: 'project-one', name: 'Stavba', radius: 1250 }]);
    expect(input.value).toBe('1250');
    expect(input.checkValidity()).toBe(true);
    expect(screen.getByText(/Dříve uložených 1250 m/)).toBeTruthy();
    fireEvent.submit(input.form);
    expect(onUpdateProject.mock.calls[0][0]).not.toHaveProperty('radius');
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.submit(input.form);
    expect(onUpdateProject).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'project-one', radius: 0 }));
  });
});
