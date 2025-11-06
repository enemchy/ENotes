from enotes_api import ENotesAPI

api = ENotesAPI()

# Создать заметку
# note = api.create_note("Заголовок", "Содержимое")

# # Прочитать
# note = api.get_note(note['id'])

# # Обновить
# api.update_note(note['id'], title="Новый заголовок")

# Поиск
results = api.search_notes("текст")
print(results)
# Удалить
# api.delete_note(note['id'])