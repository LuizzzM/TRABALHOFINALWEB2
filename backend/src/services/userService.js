import bcrypt from 'bcryptjs';
import { conflict, forbidden, notFound, badRequest } from '../utils/AppError.js';
import { toPublicUser } from '../utils/user.js';
import { removeUploadedFile } from '../middlewares/upload.js';
import { removeBlob } from '../utils/storage.js';
import { listMaybePaged } from '../utils/pagination.js';
export function createUserService({ userRepository, uploadDir, audit }) {
  const mustFind = async (id) => {
    const user = await userRepository.findById(id);
    if (!user) throw notFound('Usuário não encontrado');
    return user;
  };

  return {
    async list(actor, query = {}) {
      const { page: _p, limit: _l, sortBy: _s, sortOrder: _o, ...filters } = query;
      // Professor enxerga só alunos ativos; ADMIN enxerga todos (inclusive desativados).
      const scope = actor.role === 'PROFESSOR' ? { role: 'ALUNO', active: true } : {};
      const result = await listMaybePaged(userRepository, { ...filters, ...scope }, query);
      return Array.isArray(result)
        ? result.map(toPublicUser)
        : { ...result, data: result.data.map(toPublicUser) };
    },

    // Lista mínima de professores, para o aluno escolher no agendamento.
    async listTeachers() {
      const users = await userRepository.list({ role: 'PROFESSOR', active: true });
      return users.map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl }));
    },

    async getById(actor, id) {
      if (actor.role !== 'ADMIN' && actor.id !== id) throw forbidden();
      return toPublicUser(await mustFind(id));
    },

    async create({ name, email, password, phone, role }) {
      if (await userRepository.findByEmail(email)) throw conflict('E-mail já cadastrado');
      const passwordHash = await bcrypt.hash(password, 10);
      return toPublicUser(await userRepository.create({ name, email, passwordHash, phone, role }));
    },

    async update(actor, id, data) {
      if (actor.role !== 'ADMIN' && actor.id !== id) throw forbidden();
      if (data.role !== undefined && actor.role !== 'ADMIN') {
        throw forbidden('Apenas administradores podem alterar o perfil');
      }
      const current = await mustFind(id);

      const roleChanged = data.role !== undefined && data.role !== current.role;
      if (roleChanged) {
        if (actor.id === id) throw forbidden('Você não pode alterar o próprio perfil');
        if (current.role === 'ADMIN' && (await userRepository.countActiveAdmins()) <= 1) {
          throw conflict('Não é possível rebaixar o último administrador');
        }
        if (current.role !== 'ADMIN' && (await userRepository.countLinks(id)) > 0) {
          throw conflict(
            'Usuário possui aulas, matrículas ou registros vinculados; o perfil não pode ser alterado',
          );
        }
      }

      const { password, ...rest } = data;
      if (rest.email) {
        const other = await userRepository.findByEmail(rest.email);
        if (other && other.id !== id) throw conflict('E-mail já cadastrado');
      }
      const patch = { ...rest };
      if (password) patch.passwordHash = await bcrypt.hash(password, 10);
      const updated = await userRepository.update(id, patch);
      if (roleChanged) await audit?.record(actor, 'user.role_change', 'User', id);
      return toPublicUser(updated);
    },

    // Sem aulas: exclusão física. Com aulas: desativação (preserva o histórico acadêmico).
    // Retorna 'deleted' ou 'deactivated'.
    async remove(actor, id) {
      if (actor.id === id) throw badRequest('Você não pode excluir a própria conta');
      const user = await mustFind(id);
      if (user.role === 'ADMIN' && user.active && (await userRepository.countActiveAdmins()) <= 1) {
        throw conflict('Não é possível excluir ou desativar o último administrador');
      }
      if ((await userRepository.countLinks(id)) > 0) {
        await userRepository.update(id, { active: false });
        await audit?.record(actor, 'user.deactivate', 'User', id);
        return 'deactivated';
      }
      await userRepository.remove(id);
      removeUploadedFile(uploadDir, user.avatarUrl);
      await removeBlob(user.avatarUrl);
      await audit?.record(actor, 'user.delete', 'User', id);
      return 'deleted';
    },

    async setAvatar(id, avatarUrl) {
      const previousUrl = (await mustFind(id)).avatarUrl;
      const updated = await userRepository.update(id, { avatarUrl });
      removeUploadedFile(uploadDir, previousUrl);
      await removeBlob(previousUrl);
      return toPublicUser(updated);
    },
  };
}
