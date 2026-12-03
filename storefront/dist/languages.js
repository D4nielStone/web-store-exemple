const languages = {
  en: {
    language:"Language", country:"Country", US:"United States · USD", BR:"Brazil · BRL",
    skip:"Skip to books", home:"Folio home", store:"Ebook Store", shelf:"My shelf",
    search:"Search", searchHint:"Search by title or author", results:"Search results",
    genres:"Browse genres", all:"All books", Fiction:"Fiction", Mystery:"Mystery", Romance:"Romance",
    "Science fiction":"Science fiction", Nonfiction:"Nonfiction", pick:"EDITOR’S PICK", explore:"Explore the book",
    collection:"THE COLLECTION", browse:"Browse the bookstore", sort:"Sort by", featured:"Featured",
    price:"Price: low to high", title:"Title: A to Z", footer:"Independent ebook store", close:"Close book details",
    previous:"Previous", next:"Next", page:(n,total)=>`Page ${n} of ${total}`, count:n=>`${n} ${n===1?"book":"books"} found.`,
    save:"Save to my shelf", remove:"Remove from shelf", saved:"Book saved.", removed:"Book removed.",
    ebook:"Ebook", by:"By", emptyShelf:"No saved books match this selection.", empty:"No books match your search and genre selection.",
    reset:"Browse all books", loading:"Loading books…", error:"The catalog could not load.", retry:"Try again",
    unavailable:"This book is unavailable in the selected country."
  },
  "pt-BR": {
    language:"Idioma", country:"País", US:"Estados Unidos · USD", BR:"Brasil · BRL",
    skip:"Pular para os livros", home:"Início da Folio", store:"Loja de livros digitais", shelf:"Minha estante",
    search:"Buscar", searchHint:"Buscar por título ou autor", results:"Resultados da busca",
    genres:"Explorar gêneros", all:"Todos os livros", Fiction:"Ficção", Mystery:"Mistério", Romance:"Romance",
    "Science fiction":"Ficção científica", Nonfiction:"Não ficção", pick:"ESCOLHA DA REDAÇÃO", explore:"Explorar o livro",
    collection:"A COLEÇÃO", browse:"Explore a livraria", sort:"Ordenar por", featured:"Destaques",
    price:"Menor preço", title:"Título: A a Z", footer:"Livraria digital independente", close:"Fechar detalhes do livro",
    previous:"Anterior", next:"Próxima", page:(n,total)=>`Página ${n} de ${total}`, count:n=>`${n} ${n===1?"livro encontrado":"livros encontrados"}.`,
    save:"Salvar na minha estante", remove:"Remover da estante", saved:"Livro salvo.", removed:"Livro removido.",
    ebook:"Livro digital", by:"Por", emptyShelf:"Nenhum livro salvo corresponde a esta seleção.", empty:"Nenhum livro corresponde à sua busca e ao gênero selecionado.",
    reset:"Ver todos os livros", loading:"Carregando livros…", error:"Não foi possível carregar o catálogo.", retry:"Tentar novamente",
    unavailable:"Este livro não está disponível no país selecionado."
  }
};
