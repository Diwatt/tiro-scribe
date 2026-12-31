import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { ModelDownloadTask } from '@/Entity/ModelDownloadTask';
import { ModelDownloadTaskStatus } from '@/Entity/Value/ModelDownloadTaskStatus';
import { AbstractRepository } from './AbstractRepository';

export class ModelDownloadTaskRepository extends AbstractRepository<ModelDownloadTask> {
    public async findByCapability(capability: string): Promise<ModelDownloadTask[]> {
        return this.find({ capability });
    }

    public async findByCapabilityAndLanguage(capability: string, language: string): Promise<ModelDownloadTask[]> {
        return this.find({ capability, language });
    }

    public async findByStatus(status: ModelDownloadTaskStatus): Promise<ModelDownloadTask[]> {
        return this.find({ status });
    }

    public async findOldestPending(): Promise<ModelDownloadTask | null> {
        const items = await this.findByStatus(ModelDownloadTaskStatus.Pending);
        if (items.length === 0) {
            return null;
        }

        return items.reduce((oldest, current) =>
            current.getCreatedAt().isBefore(oldest.getCreatedAt()) ? current : oldest,
        );
    }

    public async findProcessable(): Promise<ModelDownloadTask[]> {
        const pending = await this.findByStatus(ModelDownloadTaskStatus.Pending);
        const failed = await this.findByStatus(ModelDownloadTaskStatus.Failed);

        return [...pending, ...failed.filter((item) => item.getNbRetries() < item.getMaxRetries())];
    }
}

Container.register(ModelDownloadTaskRepository, () => Database.getEntityManager().getRepository(ModelDownloadTask));
