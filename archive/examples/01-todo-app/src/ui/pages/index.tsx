import { definePage, useLoaderData } from "@kwiva/react"
import { Container, List, Paper, Text, Title } from "@kwiva/ui"

interface Todo {
  id: string
  title: string
  done: boolean
}

interface TodosClient {
  todos: {
    list(): Promise<{ data?: { data?: Todo[] } }>
  }
}

export default definePage({
  loader: async ({ client }) => {
    const result = await (client as TodosClient).todos.list()
    return { todos: result.data?.data ?? [] }
  },
  head: () => ({ title: "Todos — Kwiva" }),
  component: TodosPage,
})

function TodosPage() {
  const data = useLoaderData({ strict: false }) as { todos?: Todo[] } | undefined
  console.log("data", data)
  const todos = data?.todos ?? []
  return (
    <Container size="sm" py="xl">
      <Title order={1} mb="sm">
        Todos
      </Title>
      <Paper withBorder p="md" radius="md">
        {todos.length === 0 ? (
          <Text c="dimmed">No todos yet.</Text>
        ) : (
          <List spacing="xs">
            {todos.map((todo) => (
              <List.Item key={todo.id}>
                {todo.done ? "✓" : "○"} {todo.title}
              </List.Item>
            ))}
          </List>
        )}
      </Paper>
    </Container>
  )
}
